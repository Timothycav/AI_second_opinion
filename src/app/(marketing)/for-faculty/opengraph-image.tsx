import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "For Faculty · AI Second Opinion";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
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
              width: 72,
              height: 72,
              borderRadius: 14,
              background: "#4338ca",
              color: "white",
              fontSize: 32,
              fontWeight: 800,
              letterSpacing: "-0.04em",
            }}
          >
            AIS
          </div>
          <div
            style={{
              fontSize: 26,
              color: "#475569",
              fontWeight: 500,
              letterSpacing: "-0.01em",
            }}
          >
            AI Second Opinion
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginTop: "auto",
            gap: 20,
          }}
        >
          <div
            style={{
              fontSize: 28,
              fontWeight: 600,
              color: "#4338ca",
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            For faculty
          </div>
          <div
            style={{
              fontSize: 72,
              fontWeight: 700,
              color: "#0f172a",
              letterSpacing: "-0.03em",
              lineHeight: 1.05,
            }}
          >
            Measure AI literacy
            <br />
            in your classroom.
          </div>
        </div>

        <div
          style={{
            position: "absolute",
            left: 96,
            bottom: 48,
            right: 96,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 22,
            color: "#64748b",
          }}
        >
          <div style={{ display: "flex" }}>
            Detection rate · Over-reliance · Justification score
          </div>
          <div style={{ display: "flex" }}>aisecondopinion.com</div>
        </div>
      </div>
    ),
    { ...size },
  );
}
