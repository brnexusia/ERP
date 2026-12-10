import { notFound } from "next/navigation";
import { ModuleShell } from "@/app/module-shell";
import { hasPermission } from "@/lib/auth/permissions";
import { requireTenantContext } from "@/lib/tenant";
import { UsersWorkspace } from "./users-workspace";

export default async function UsersPage() {
  const session = await requireTenantContext();
  if (!hasPermission(session.role, "users:manage")) notFound();
  return (
    <ModuleShell
      active="users"
      organizationName={session.organizationName}
      userName={session.userName}
      role={session.role}
    >
      <UsersWorkspace actorRole={session.role} />
    </ModuleShell>
  );
}
