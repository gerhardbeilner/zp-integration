import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@/contexts/AuthContext";
import AdminLayout from "@/components/AdminLayout";
import { AdminDataProvider } from "@/contexts/AdminDataContext";

function AdminLayoutWithProvider() {
  const { user, isAdmin, loading } = useAuth();
  if (loading || !user || !isAdmin) return <AdminLayout />;
  return (
    <AdminDataProvider>
      <AdminLayout />
    </AdminDataProvider>
  );
}

export const Route = createFileRoute("/admin")({
  component: AdminLayoutWithProvider,
});
