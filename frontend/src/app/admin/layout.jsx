import "./dashboard.css";

export const metadata = {
  title: "Super Admin | InteriorCalculator",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }) {
  return <div className="admin-surface">{children}</div>;
}
