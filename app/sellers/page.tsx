import { notFound } from "next/navigation";
import { ModuleShell } from "@/app/module-shell";
import { hasPermission } from "@/lib/auth/permissions";
import { requireTenantContext } from "@/lib/tenant";
import { SellersWorkspace } from "./sellers-workspace";

export default async function SellersPage() {
  const session = await requireTenantContext();
  if (!hasPermission(session.role, "sales:read") || !hasPermission(session.role, "clients:read")) notFound();
  return (
    <ModuleShell active="sellers" organizationName={session.organizationName}
      userName={session.userName} role={session.role}>
      <SellersWorkspace canManage={hasPermission(session.role, "organization:manage")} />
    </ModuleShell>
  );
}
