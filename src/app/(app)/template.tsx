/** Re-mounts on every navigation so each page plays its entrance animation. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="fx-page">{children}</div>;
}
