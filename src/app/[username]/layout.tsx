import type { Metadata } from "next";
import { getProfile } from "@/lib/profile";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;

  try {
    const result = await getProfile(username);

    if (result.ok) {
      const user = result.data.user;
      const displayName = (typeof user?.displayName === 'string' && user.displayName) || username;
      const pfpUrl = (typeof user?.pfpUrl === 'string' && user.pfpUrl) || '/assets/img/avatar.jpg';

      return {
        title: `${displayName} (~${username}) - Remilia Stats`,
        openGraph: {
          title: `${displayName} (~${username})`,
          images: [pfpUrl],
        },
        twitter: {
          card: 'summary',
          title: `${displayName} (~${username})`,
          images: [pfpUrl],
        },
      };
    }
  } catch (error) {
    console.warn('Profile metadata fetch failed:', error);
  }

  return {
    title: `~${username} - Remilia Stats`,
    openGraph: {
      title: `~${username}`,
      images: ['/assets/img/avatar.jpg'],
    },
    twitter: {
      card: 'summary',
      title: `~${username}`,
      images: ['/assets/img/avatar.jpg'],
    },
  };
}

export default function ProfileLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
