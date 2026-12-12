import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./lib/auth";
import { ToastProvider } from "./lib/toast";
import { Layout } from "./components/Layout";
import { LoginPage } from "./pages/Login";
import { Protected, SetupNotice } from "./pages/Protected";
import { DashboardPage } from "./pages/Dashboard";
import { OrdersPage } from "./pages/Orders";
import { UsersPage } from "./pages/Users";
import { UserDetailPage } from "./pages/UserDetail";
import { TopupsPage } from "./pages/Topups";
import { CouponsPage } from "./pages/Coupons";
import { CatalogPage } from "./pages/Catalog";
import { ContentPage } from "./pages/Content";
import { SupportPage } from "./pages/Support";
import { NotificationsPage } from "./pages/Notifications";
import { SettingsPage } from "./pages/Settings";
import { AuditPage } from "./pages/Audit";
import { StaffPage } from "./pages/Staff";

function LoginRoute() {
  const { session, staff, loading } = useAuth();
  if (loading) return null;
  if (session && staff) return <Navigate to="/" replace />;
  return <LoginPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <SetupNotice />
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginRoute />} />
            <Route
              element={
                <Protected>
                  <Layout />
                </Protected>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="orders" element={<OrdersPage />} />
              <Route path="users" element={<UsersPage />} />
              <Route path="users/:id" element={<UserDetailPage />} />
              <Route path="topups" element={<TopupsPage />} />
              <Route path="coupons" element={<CouponsPage />} />
              <Route path="catalog" element={<CatalogPage />} />
              <Route path="content" element={<ContentPage />} />
              <Route path="support" element={<SupportPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="audit" element={<AuditPage />} />
              <Route path="staff" element={<StaffPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
