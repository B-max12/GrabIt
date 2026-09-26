import { render, screen } from "@testing-library/react";
import { DownloadStatusBadge } from "../DownloadStatusBadge";

describe("DownloadStatusBadge", () => {
  it("renders the human-readable label", () => {
    render(<DownloadStatusBadge status="downloading" />);
    expect(screen.getByText("Downloading")).toBeInTheDocument();
  });
  it("renders failure states distinctly", () => {
    render(<DownloadStatusBadge status="failed" />);
    expect(screen.getByText("Failed")).toBeInTheDocument();
  });
});
