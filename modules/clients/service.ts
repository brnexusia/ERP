import { Prisma, type ClientDocumentType, type MembershipRole } from "@prisma/client";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth/permissions";
import { detectDocumentType } from "@/modules/clients/document";
import type { ClientCreateInput, ClientUpdateInput } from "@/modules/clients/schema";

export type ClientAccessContext = {
  organizationId: string;
  userId: string;
  role: MembershipRole;
};

export class ClientConflictError extends Error {
  constructor() {
    super("Já existe um cliente com este CPF/CNPJ nesta empresa.");
    this.name = "ClientConflictError";
  }
}

export class ClientInvalidRepresentativeError extends Error {
  constructor() {
    super("Representante não encontrado nesta empresa. Escolha um representante válido.");
    this.name = "ClientInvalidRepresentativeError";
  }
}

export class ClientNotFoundError extends Error {
  constructor() {
    super("Cliente não encontrado.");
    this.name = "ClientNotFoundError";
  }
}

function throwIfUniqueConflict(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new ClientConflictError();
  }
  throw error;
}

function clientInclude() {
  return {
    address: true,
    segment: true,
    responsibleSeller: { select: { id: true, userId: true, role: true, user: { select: { id: true, name: true } } } },
    representative: { select: { id: true, name: true, whatsapp: true } },
  };
}

async function verifyRepresentative(
  tx: Prisma.TransactionClient,
  organizationId: string,
  representativeId: string | null | undefined,
) {
  if (!representativeId) return;
  const match = await tx.representative.findFirst({
    where: { id: representativeId, organizationId },
    select: { id: true },
  });
  if (!match) throw new ClientInvalidRepresentativeError();
}

export async function listClients(context: ClientAccessContext) {
  assertPermission(context.role, "clients:read");

  return db.client.findMany({
    where: { organizationId: context.organizationId },
    include: clientInclude(),
    orderBy: [{ name: "asc" }, { createdAt: "asc" }],
  });
}

export async function getClient(context: ClientAccessContext, clientId: string) {
  assertPermission(context.role, "clients:read");

  return db.client.findFirst({
    where: {
      id: clientId,
      organizationId: context.organizationId,
    },
    include: clientInclude(),
  });
}

export async function createClient(context: ClientAccessContext, input: ClientCreateInput) {
  assertPermission(context.role, "clients:write");
  const documentType = detectDocumentType(input.document);
  if (!documentType) throw new Error("CPF/CNPJ inválido.");

  try {
    return await db.$transaction(async (tx) => {
      await verifyRepresentative(tx, context.organizationId, input.representativeId);
      const client = await tx.client.create({
        data: {
          organizationId: context.organizationId,
          name: input.name,
          documentType,
          document: input.document,
          whatsapp: input.whatsapp,
          email: input.email,
          instagram: input.instagram ?? null,
          priceTableKey: input.priceTableKey ?? "LOJA",
          representativeId: input.representativeId ?? null,
          inactivityDaysOverride: input.inactivityDaysOverride ?? null,
          address: {
            create: {
              organizationId: context.organizationId,
              postalCode: input.address.postalCode,
              street: input.address.street,
              number: input.address.number,
              complement: input.address.complement ?? null,
              district: input.address.district,
              city: input.address.city,
              state: input.address.state,
              country: input.address.country,
            },
          },
        },
        include: clientInclude(),
      });

      await tx.auditLog.create({
        data: {
          organizationId: context.organizationId,
          userId: context.userId,
          action: "CLIENT_CREATE",
          entityType: "Client",
          entityId: client.id,
          metadata: { documentType },
        },
      });

      return client;
    });
  } catch (error) {
    throwIfUniqueConflict(error);
  }
}

export async function updateClient(
  context: ClientAccessContext,
  clientId: string,
  input: ClientUpdateInput,
) {
  assertPermission(context.role, "clients:write");

  try {
    return await db.$transaction(async (tx) => {
      const current = await tx.client.findFirst({
        where: {
          id: clientId,
          organizationId: context.organizationId,
        },
        include: { address: true },
      });

      if (!current) throw new ClientNotFoundError();
      await verifyRepresentative(tx, context.organizationId, input.representativeId);

      let documentType: ClientDocumentType | undefined;
      if (input.document) {
        const detectedDocumentType = detectDocumentType(input.document);
        if (!detectedDocumentType) throw new Error("CPF/CNPJ inválido.");
        documentType = detectedDocumentType;
      }

      if (input.address && !current.address) {
        throw new Error("Endereço do cliente não encontrado.");
      }

      const client = await tx.client.update({
        where: { id: current.id },
        data: {
          name: input.name,
          document: input.document,
          documentType,
          whatsapp: input.whatsapp,
          email: input.email,
          instagram: input.instagram,
          priceTableKey: input.priceTableKey,
          representativeId: input.representativeId,
          inactivityDaysOverride: input.inactivityDaysOverride,
          address: input.address
            ? {
                update: {
                  postalCode: input.address.postalCode,
                  street: input.address.street,
                  number: input.address.number,
                  complement: input.address.complement,
                  district: input.address.district,
                  city: input.address.city,
                  state: input.address.state,
                  country: input.address.country,
                },
              }
            : undefined,
        },
        include: clientInclude(),
      });

      await tx.auditLog.create({
        data: {
          organizationId: context.organizationId,
          userId: context.userId,
          action: "CLIENT_UPDATE",
          entityType: "Client",
          entityId: client.id,
        },
      });

      return client;
    });
  } catch (error) {
    if (error instanceof ClientNotFoundError) throw error;
    throwIfUniqueConflict(error);
  }
}
