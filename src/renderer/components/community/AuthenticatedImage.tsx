import { useEffect, useState } from "react";
import { getCurrentSession } from "@renderer/lib/supabase";

export function AuthenticatedImage({ src, alt = "" }: { src: string; alt?: string }) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let nextObjectUrl: string | null = null;

    async function load() {
      const session = await getCurrentSession();
      if (!session?.access_token) {
        return;
      }

      const response = await fetch(src, {
        headers: {
          Authorization: `Bearer ${session.access_token}`
        }
      });

      if (!response.ok) {
        return;
      }

      const blob = await response.blob();
      nextObjectUrl = URL.createObjectURL(blob);
      if (!cancelled) {
        setObjectUrl(nextObjectUrl);
      }
    }

    void load();

    return () => {
      cancelled = true;
      if (nextObjectUrl) {
        URL.revokeObjectURL(nextObjectUrl);
      }
    };
  }, [src]);

  if (!objectUrl) {
    return <span>MW</span>;
  }

  return <img src={objectUrl} alt={alt} />;
}
