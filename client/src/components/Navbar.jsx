import { Link, useLocation } from "react-router-dom";

export default function Navbar() {
  const location = useLocation();

  const links = [
    { path: "/", label: "Dashboard" },
    { path: "/history", label: "History" },
  ];

  return (
    <nav className="border-b border-gray-200 bg-white px-6 py-4 flex items-center justify-between shadow-sm">
      <div className="flex items-center gap-2">
        <span className="text-2xl">🩺</span>
        <span className="text-gray-900 font-bold text-xl tracking-tight">
          Net<span className="text-green-600">Doc</span>
        </span>
      </div>
      <div className="flex items-center gap-1">
        {links.map((link) => (
          <Link
            key={link.path}
            to={link.path}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              location.pathname === link.path
                ? "bg-green-100 text-green-700"
                : "text-gray-500 hover:text-gray-900 hover:bg-gray-100"
            }`}
          >
            {link.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}