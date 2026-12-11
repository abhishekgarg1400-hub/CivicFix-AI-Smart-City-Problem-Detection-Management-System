import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, LogOut, MapPin, PlusCircle, Shield, Wrench } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { notificationsApi } from "../api";
import { useAuth } from "../context";
import { roleHomePath } from "./ProtectedRoute";

const DEMO_SWITCH_ACCOUNTS = [
  { label: "Citizen", email: "citizen@civicfix.dev", pass: "Citizen123!", role: "citizen" },
  { label: "Admin", email: "admin@civicfix.dev", pass: "Admin123!", role: "admin" },
  { label: "Worker", email: "worker1@civicfix.dev", pass: "Worker123!", role: "field_worker" },
] as const;

export function Navbar() {
  const { user, login, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [notifOpen, setNotifOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);

  const { data: notifData } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => notificationsApi.list(false),
    enabled: Boolean(user),
    refetchInterval: 15_000,
  });

  const markOneMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  if (!user) return null;

  const isDemoAccount = user.email.endsWith("@civicfix.dev");

  const handleSwitchDemoRole = async (email: string, pass: string) => {
    setSwitchingRole(true);
    try {
      const nextUser = await login(email, pass);
      queryClient.clear();
      navigate(roleHomePath(nextUser.role));
    } finally {
      setSwitchingRole(false);
    }
  };

  const navLinks = [
    { to: "/dashboard", label: "Citizen Portal", icon: MapPin, roles: ["citizen", "admin"] },
    { to: "/report", label: "Report Issue", icon: PlusCircle, roles: ["citizen", "admin"] },
    { to: "/admin", label: "Command Center", icon: Shield, roles: ["admin"] },
    { to: "/worker", label: "Field Queue", icon: Wrench, roles: ["field_worker", "admin"] },
  ].filter((item) => item.roles.includes(user.role));

  const unreadCount = notifData?.unread_count ?? 0;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2 font-bold text-lg text-white">
            <span className="h-8 w-8 rounded-lg bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
              CF
            </span>
            <span>CivicFix AI</span>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {navLinks.map((link) => {
              const Icon = link.icon;
              const active = location.pathname === link.to;
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                    active
                      ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                      : "text-slate-300 hover:bg-slate-900 hover:text-white"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {isDemoAccount && (
            <div className="hidden lg:flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 p-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 px-1.5">
                View as:
              </span>
              {DEMO_SWITCH_ACCOUNTS.map((acc) => (
                <button
                  key={acc.role}
                  type="button"
                  disabled={switchingRole}
                  onClick={() => handleSwitchDemoRole(acc.email, acc.pass)}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition cursor-pointer ${
                    user.role === acc.role
                      ? "bg-cyan-500 text-slate-950"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {acc.label}
                </button>
              ))}
            </div>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label="Notifications"
              className="relative p-2 rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:text-white hover:border-slate-700 transition cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">Notifications</span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => markAllMutation.mutate()}
                      className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/70">
                  {notifData?.items.length ? (
                    notifData.items.map((item) => (
                      <div
                        key={item.id}
                        className={`p-3 text-sm transition ${
                          item.is_read
                            ? "bg-slate-900/40 text-slate-400"
                            : "bg-slate-800/50 text-slate-100"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            className="text-left flex-1 cursor-pointer"
                            onClick={() => {
                              if (!item.is_read) markOneMutation.mutate(item.id);
                              setNotifOpen(false);
                              if (item.issue_id) navigate(`/issues/${item.issue_id}`);
                            }}
                          >
                            <p className="font-medium text-xs text-cyan-300">{item.title}</p>
                            <p className="text-xs mt-0.5 leading-relaxed">{item.message}</p>
                          </button>
                          {!item.is_read && (
                            <span className="h-2 w-2 rounded-full bg-cyan-400 mt-1 shrink-0" />
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="p-4 text-xs text-slate-400 text-center">No notifications yet.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="hidden sm:flex flex-col text-right leading-tight">
            <span className="text-xs font-medium text-white">{user.full_name}</span>
            <span className="text-[11px] uppercase tracking-wider text-cyan-400">
              {user.role.replace("_", " ")}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              logout();
              navigate("/login");
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 text-xs font-medium text-slate-300 hover:text-white hover:border-slate-700 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </div>

      {/* Mobile navigation + role switcher */}
      <div className="md:hidden border-t border-slate-800/80 px-3 py-2 flex gap-2 overflow-x-auto">
        {navLinks.map((link) => {
          const active = location.pathname === link.to;
          return (
            <Link
              key={link.to}
              to={link.to}
              className={`px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap ${
                active ? "bg-cyan-500/20 text-cyan-300" : "text-slate-300 bg-slate-900"
              }`}
            >
              {link.label}
            </Link>
          );
        })}
        {isDemoAccount &&
          DEMO_SWITCH_ACCOUNTS.filter((a) => a.role !== user.role).map((acc) => (
            <button
              key={acc.role}
              type="button"
              onClick={() => handleSwitchDemoRole(acc.email, acc.pass)}
              className="px-2.5 py-1 rounded-lg text-xs border border-cyan-500/30 text-cyan-300 whitespace-nowrap"
            >
              Switch: {acc.label}
            </button>
          ))}
      </div>
    </header>
  );
}
