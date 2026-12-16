import { NextRequest, NextResponse } from 'next/server';
import { getRedisClient } from '@/lib/redis';

interface StoredUser {
  username: string;
  displayName: string;
  pfpUrl: string;
  beetles: number;
  pokes: number;
  socialCredit: number;
  rank: number;
  pokesRank?: number;
  socialCreditRank?: number;
}

const NUMERIC_SORT_FIELDS = ['beetles', 'pokes', 'socialCredit', 'rank', 'pokesRank', 'socialCreditRank'] as const;
type NumericSortField = typeof NUMERIC_SORT_FIELDS[number];

function isNumericSortField(field: string): field is NumericSortField {
  return (NUMERIC_SORT_FIELDS as readonly string[]).includes(field);
}

export async function GET(request: NextRequest) {
  try {
    const redis = await getRedisClient();

    // Get pagination parameters
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '25');
    const search = searchParams.get('search') || '';
    const sortBy = searchParams.get('sortBy') || 'beetles';
    const sortDirection = searchParams.get('sortDirection') || 'desc';

    // Validate parameters
    if (page < 1 || limit < 1 || limit > 100) {
      return NextResponse.json(
        { error: 'Invalid pagination parameters' },
        { status: 400 }
      );
    }

    // Get leaderboard data from Redis
    const leaderboardData = await redis.get('beetles-leaderboard');
    const metaData = await redis.get('beetles-leaderboard-meta');

    if (!leaderboardData) {
      return NextResponse.json(
        {
          error: 'Leaderboard data not available yet. Please wait for initial sync.',
          users: [],
          pagination: { page: 1, limit: 25, total: 0, pages: 0 },
          meta: { lastUpdated: null, totalUsers: 0 }
        },
        { status: 202 } // 202 Accepted - processing
      );
    }

    // Upstash REST returns already parsed data, standard Redis returns string
    let allUsers: StoredUser[];
    let meta;

    try {
      allUsers = typeof leaderboardData === 'string' ? JSON.parse(leaderboardData) : leaderboardData;
      meta = metaData ? (typeof metaData === 'string' ? JSON.parse(metaData) : metaData) : {};
    } catch {
      // If parsing fails, data is already an object
      allUsers = leaderboardData as StoredUser[];
      meta = metaData || {};
    }

    // Filter by search query if provided
    let filteredUsers = allUsers;
    if (search.trim()) {
      const searchLower = search.toLowerCase();
      // First try exact username match
      const exactMatch = allUsers.find((user) =>
        user.username.toLowerCase() === searchLower
      );

      if (exactMatch) {
        filteredUsers = [exactMatch];
      } else {
        // Fall back to partial match
        filteredUsers = allUsers.filter((user) =>
          user.username.toLowerCase().includes(searchLower) ||
          user.displayName.toLowerCase().includes(searchLower)
        );
      }
    }

    // Sort users
    // Unknown sort fields keep the stored order (beetles, highest first)
    filteredUsers.sort((a, b) => {
      if (sortBy === 'username' || sortBy === 'user') {
        const aName = a.username.toLowerCase();
        const bName = b.username.toLowerCase();
        return sortDirection === 'desc' ? bName.localeCompare(aName) : aName.localeCompare(bName);
      }
      if (!isNumericSortField(sortBy)) return 0;
      const aValue = a[sortBy] || 0;
      const bValue = b[sortBy] || 0;
      return sortDirection === 'desc' ? bValue - aValue : aValue - bValue;
    });

    // Map users and select appropriate rank based on sort
    filteredUsers = filteredUsers.map((user) => {
      // Use pre-computed ranks from Redis based on current sort
      let displayRank = user.rank; // Default to beetles rank

      if (sortBy === 'pokes') {
        displayRank = user.pokesRank || user.rank;
      } else if (sortBy === 'socialCredit') {
        displayRank = user.socialCreditRank || user.rank;
      }

      return {
        ...user,
        rank: displayRank, // Override rank with the one matching current sort
      };
    });

    // Calculate pagination
    const total = filteredUsers.length;
    const pages = Math.ceil(total / limit);
    const startIndex = (page - 1) * limit;
    const endIndex = startIndex + limit;

    // Get the page of users
    const rankedUsers = filteredUsers.slice(startIndex, endIndex);

    return NextResponse.json({
      users: rankedUsers,
      pagination: {
        page,
        limit,
        total,
        pages,
        hasNext: page < pages,
        hasPrev: page > 1,
      },
      meta: {
        lastUpdated: meta.lastUpdated,
        totalUsers: meta.totalUsers || allUsers.length,
        totalPokes: meta.totalPokes || 0,
        activeUsers: meta.activeUsers || 0,
        searchQuery: search || null,
      }
    });

  } catch (error) {
    console.error('Leaderboard API error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch leaderboard data' },
      { status: 500 }
    );
  }
}
