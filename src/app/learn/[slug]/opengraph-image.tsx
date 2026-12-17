import { ImageResponse } from "next/og";
import { getArticle } from "@/lib/learn/content";

export const runtime = "edge";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

type Props = { params: Promise<{ slug: string }> };

export async function generateImageMetadata({ params }: Props) {
  const { slug } = await params;
  const article = await getArticle(slug);
  return [
    {
      id: slug,
      alt: article?.frontmatter.title ?? "AI Second Opinion — Learn",
    },
  ];
}

export default async function OpenGraphImage({ params }: Props) {
  const { slug } = await params;
  const article = await getArticle(slug);
  const title = article?.frontmatter.title ?? "AI Second Opinion";
  const description =
    article?.frontmatter.description ?? "Calibrated AI trust, measured.";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: "#f8fafc",
          padding: "96px",
          fontFamily: "system-ui, sans-serif",
          position: "relative",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 56,
              height: 56,
              borderRadius: 11,
              background: "#4338ca",
              color: "white",
              fontSize: 24,
              fontWeight: 800,
              letterSpacing: "-0.04em",
            }}
          >
            AIS
          </div>
          <div
            style={{
              fontSize: 22,
              color: "#475569",
              fontWeight: 500,
              letterSpacing: "-0.01em",
            }}
          >
            AI Second Opinion · Learn
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginTop: "auto",
            gap: 24,
          }}
        >
          <div
            style={{
              fontSize: title.length > 50 ? 60 : 72,
              fontWeight: 700,
              color: "#0f172a",
              letterSpacing: "-0.03em",
              lineHeight: 1.08,
            }}
          >
            {title}
          </div>
          <div
            style={{
              fontSize: 32,
              color: "#475569",
              letterSpacing: "-0.01em",
              lineHeight: 1.3,
            }}
          >
            {description}
          </div>
        </div>

        <div
          style={{
            position: "absolute",
            left: 96,
            bottom: 48,
            right: 96,
            display: "flex",
            justifyContent: "flex-end",
            fontSize: 20,
            color: "#94a3b8",
          }}
        >
          aisecondopinion.com
        </div>
      </div>
    ),
    { ...size },
  );
}
