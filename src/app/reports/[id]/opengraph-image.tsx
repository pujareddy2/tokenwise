import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { isPublicReportId } from "@/lib/public-report-url";
import { getPublicReportById } from "@/server/reports/store";

export const alt = "TokenWise LLM cost optimization estimate";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export default async function OpenGraphImage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isPublicReportId(id)) notFound();
  const report = await getPublicReportById(id);
  if (!report) notFound();

  return new ImageResponse(
    <div style={{
      background: "#f7f9fc",
      color: "#101828",
      display: "flex",
      flexDirection: "column",
      fontFamily: "Arial, sans-serif",
      height: "100%",
      justifyContent: "space-between",
      padding: "64px 72px",
      width: "100%",
    }}>
      <div style={{ color: "#2563eb", display: "flex", fontSize: 28, fontWeight: 700 }}>TokenWise</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ color: "#475467", display: "flex", fontSize: 25 }}>Estimated monthly LLM costs</div>
        <div style={{ display: "flex", gap: 52 }}>
          <Metric label="Current spend" value={usd.format(report.totals.currentMonthlyUsd)} />
          <Metric label="Optimized spend" value={usd.format(report.totals.optimizedMonthlyUsd)} />
          <Metric label="Estimated savings" value={usd.format(report.totals.monthlySavingsUsd)} accent />
        </div>
      </div>
      <div style={{ color: "#667085", display: "flex", fontSize: 20 }}>Estimate based on verified catalogue pricing at report creation</div>
    </div>,
    { ...size },
  );
}

function Metric({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div style={{ background: "white", border: "1px solid #e4e7ec", borderRadius: 18, display: "flex", flexDirection: "column", gap: 14, padding: "24px 28px" }}>
      <div style={{ color: "#667085", display: "flex", fontSize: 19 }}>{label}</div>
      <div style={{ color: accent ? "#15803d" : "#101828", display: "flex", fontSize: 42, fontWeight: 700 }}>{value}</div>
    </div>
  );
}
