"use server";
import { safeInternalPath } from "@/lib/safe-navigation";

import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ExpenseCategory, FinancialDocumentLineKind, FinancialDocumentType, Prisma, RecordStatus, ServiceDirection, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { formatPhoneTR, monthKey, normalizePhoneDigitsTR, parseTurkishMoney } from "@/lib/format";
import { readSessionToken } from "@/lib/auth";
import { expenseCategoryTitle, serviceDirectionTitle } from "@/lib/labels";
import { buildMonthlyTransferPlan } from "@/lib/monthly-transfer";
import { expenseGrossBasis,percentageExpenseAmount } from "@/lib/expense-percentage";
import { recordAudit } from "@/lib/audit";
import {
  assignmentAccessWhere,
  canEditOperations,
  canManageSubcontractors,
  canManageUsers,
  isManager,
  isServiceSupervisor,
  projectAccessWhere,
  routeAccessWhere,
  vehicleAccessWhere
} from "@/lib/permissions";

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function numberValue(formData: FormData, key: string) {
  return Number(String(formData.get(key) ?? "0").replace(",", ".")) || 0;
}

function moneyValue(formData: FormData, key: string) {
  return parseTurkishMoney(formData.get(key));
}

function ratingValue(formData: FormData, key: string) {
  const value = Math.round(numberValue(formData, key));
  return Number.isFinite(value) ? Math.min(5, Math.max(1, value)) : 0;
}

function ids(formData: FormData, key: string) {
  return formData.getAll(key).map(String).filter(Boolean);
}

function optional(formData: FormData, key: string) {
  const value = text(formData, key);
  return value.length ? value : null;
}

function optionalId(formData: FormData, key: string) {
  const value = optional(formData, key);
  return value && value !== "none" ? value : null;
}

function returnTo(formData: FormData, fallback: string) {
  const value = text(formData, "_returnTo");
  return safeInternalPath(value,fallback) as any;
}

function dateValue(formData: FormData, key: string) {
  const value = text(formData, key);
  return value ? new Date(`${value}T12:00:00`) : new Date();
}

function optionalDateValue(formData: FormData, key: string) {
  const value = text(formData, key);
  return value ? new Date(`${value}T12:00:00`) : null;
}

function dateKey(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

function surveyReturnPath(vehicleId: string, status: string) {
  return `/anket/arac/${encodeURIComponent(vehicleId)}?sent=${encodeURIComponent(status)}`;
}

function redirectSurvey(vehicleId: string, status: string): never {
  redirect(surveyReturnPath(vehicleId, status) as never);
}

function periodFromMonthKey(value: string) {
  const safeValue = /^\d{4}-\d{2}$/.test(value) ? value : monthKey();
  const [year, month] = safeValue.split("-").map(Number);
  return {
    monthKey: safeValue,
    startDate: new Date(year, month - 1, 1, 0, 0, 0, 0),
    endDate: new Date(year, month, 0, 23, 59, 59, 999)
  };
}

function timeValue(date: Date, time: string) {
  const [hour = "0", minute = "0"] = time.split(":");
  const next = new Date(date);
  next.setHours(Number(hour), Number(minute), 0, 0);
  return next;
}

function endOfToday() {
  const value = new Date();
  value.setHours(23, 59, 59, 999);
  return value;
}

function recordStatus(formData: FormData, key: string, fallback: RecordStatus) {
  const value = text(formData, key);
  return Object.values(RecordStatus).includes(value as RecordStatus) ? (value as RecordStatus) : fallback;
}

function serviceDirection(formData: FormData) {
  const value = text(formData, "direction");
  return Object.values(ServiceDirection).includes(value as ServiceDirection) ? (value as ServiceDirection) : ServiceDirection.MORNING;
}

function userRole(formData: FormData) {
  const value = text(formData, "role");
  return Object.values(UserRole).includes(value as UserRole) ? (value as UserRole) : UserRole.SUBCONTRACTOR;
}

function expenseCategory(formData: FormData) {
  const value = text(formData, "category");
  return Object.values(ExpenseCategory).includes(value as ExpenseCategory) ? (value as ExpenseCategory) : ExpenseCategory.OTHER;
}

async function expenseVehicleId(subcontractorId: string, vehicleId: string | null) {
  if (!vehicleId) return null;
  const vehicle = await prisma.vehicle.findFirst({
    where: { id: vehicleId, subcontractorId },
    select: { id: true }
  });
  return vehicle?.id ?? null;
}

async function currentSessionUser() {
  const sessionCookie = (await cookies()).get("transitos_session")?.value;
  return sessionCookie ? await readSessionToken(sessionCookie).catch(() => null) : null;
}

async function requireOperationsEditor() {
  const user = await currentSessionUser();
  if (!user || !canEditOperations(user)) redirect("/transitos/dashboard");
  return user;
}

async function requireSubcontractorManager() {
  const user = await currentSessionUser();
  if (!user || !canManageSubcontractors(user)) redirect("/transitos/dashboard");
  return user;
}

async function requireUserManager() {
  const user = await currentSessionUser();
  if (!user || !canManageUsers(user)) redirect("/transitos/dashboard");
  return user;
}

type CurrentSessionUser = NonNullable<Awaited<ReturnType<typeof currentSessionUser>>>;

async function accessibleProject(user: CurrentSessionUser, id: string) {
  if (!id) return null;
  return prisma.project.findFirst({
    where: { AND: [{ id }, projectAccessWhere(user)] },
    select: { id: true }
  });
}

async function accessibleRoute(user: CurrentSessionUser, id: string) {
  if (!id) return null;
  return prisma.serviceRoute.findFirst({
    where: { AND: [{ id }, routeAccessWhere(user)] },
    select: { id: true, projectId: true, defaultClientPricePerService: true }
  });
}

async function accessibleVehicle(user: CurrentSessionUser, id: string) {
  if (!id) return null;
  return prisma.vehicle.findFirst({
    where: { AND: [{ id }, vehicleAccessWhere(user)] },
    select: { id: true }
  });
}

function persistedUserId(user: Awaited<ReturnType<typeof currentSessionUser>>) {
  return user?.id && user.id !== "admin" ? user.id : undefined;
}

export async function createSubcontractor(formData: FormData) {
  const user = await requireSubcontractorManager();
  const loginId = text(formData, "loginId");
  const password = text(formData, "password") || "1234";
  const subcontractor = await prisma.subcontractor.create({
    data: {
      companyName: text(formData, "companyName"),
      authorizedPerson: text(formData, "authorizedPerson"),
      phone: formatPhoneTR(text(formData, "phone")),
      email: optional(formData, "email"),
      taxOffice: optional(formData, "taxOffice"),
      taxNumber: optional(formData, "taxNumber"),
      iban: optional(formData, "iban"),
      address: optional(formData, "address"),
      notes: optional(formData, "notes"),
      status: text(formData, "status") === "PASSIVE" ? RecordStatus.PASSIVE : RecordStatus.ACTIVE
    }
  });

  if (loginId) {
    const passwordHash = await bcrypt.hash(password, 10);
    await prisma.user.upsert({
      where: { loginId },
      create: {
        loginId,
        passwordHash,
        displayName: subcontractor.companyName,
        role: "SUBCONTRACTOR",
        subcontractorId: subcontractor.id
      },
      update: {
        passwordHash,
        displayName: subcontractor.companyName,
        role: "SUBCONTRACTOR",
        subcontractorId: subcontractor.id,
        serviceProjects: { set: [] },
        ownerProjects: { set: [] }
      }
    });
  }
  await recordAudit(user, { action: "CREATE", entityType: "SUBCONTRACTOR", entityId: subcontractor.id, summary: `${subcontractor.companyName} taşeronu eklendi` });
  redirect(returnTo(formData, "/transitos/subcontractors"));
}

export async function updateSubcontractor(formData: FormData) {
  const user = await requireSubcontractorManager();
  const id = text(formData, "id");
  const loginId = text(formData, "loginId");
  const password = text(formData, "password");
  const subcontractor = await prisma.subcontractor.update({
    where: { id },
    data: {
      companyName: text(formData, "companyName"),
      authorizedPerson: text(formData, "authorizedPerson"),
      phone: formatPhoneTR(text(formData, "phone")),
      email: optional(formData, "email"),
      taxOffice: optional(formData, "taxOffice"),
      taxNumber: optional(formData, "taxNumber"),
      iban: optional(formData, "iban"),
      address: optional(formData, "address"),
      notes: optional(formData, "notes"),
      status: text(formData, "status") === "PASSIVE" ? RecordStatus.PASSIVE : RecordStatus.ACTIVE
    }
  });

  if (loginId) {
    const existing = await prisma.user.findFirst({ where: { subcontractorId: id } });
    await prisma.user.upsert({
      where: { loginId: existing?.loginId ?? loginId },
      create: {
        loginId,
        passwordHash: await bcrypt.hash(password || "1234", 10),
        displayName: subcontractor.companyName,
        role: "SUBCONTRACTOR",
        subcontractorId: id
      },
      update: {
        loginId,
        displayName: subcontractor.companyName,
        ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {})
      }
    });
  }
  await recordAudit(user, { action: "UPDATE", entityType: "SUBCONTRACTOR", entityId: id, summary: `${subcontractor.companyName} taşeronu güncellendi` });
  redirect(returnTo(formData, "/transitos/subcontractors"));
}

export async function createAccessUser(formData: FormData) {
  const manager = await requireUserManager();
  const role = userRole(formData);
  const projectIds = formData.getAll("projectIds").map(String).filter(Boolean);
  const companyIds = ids(formData, "companyIds");
  const loginId = text(formData, "loginId");
  const passwordHash = await bcrypt.hash(text(formData, "password") || "1234", 10);
  const account = await prisma.user.upsert({
    where: { loginId },
    create: {
      loginId,
      passwordHash,
      displayName: text(formData, "displayName"),
      role,
      subcontractorId: role === UserRole.SUBCONTRACTOR ? optionalId(formData, "subcontractorId") : null,
      serviceProjects: role === UserRole.SERVICE_SUPERVISOR
        ? { connect: projectIds.map((id) => ({ id })) }
        : undefined,
      ownerProjects: undefined,
      ownerCompanies: role === UserRole.PROJECT_OWNER ? { connect: companyIds.map((id) => ({ id })) } : undefined
    },
    update: {
      passwordHash,
      displayName: text(formData, "displayName"),
      role,
      subcontractorId: role === UserRole.SUBCONTRACTOR ? optionalId(formData, "subcontractorId") : null,
      serviceProjects: { set: role === UserRole.SERVICE_SUPERVISOR ? projectIds.map((id) => ({ id })) : [] },
      ownerProjects: { set: [] },
      ownerCompanies: { set: role === UserRole.PROJECT_OWNER ? companyIds.map((id) => ({ id })) : [] }
    }
  });
  await recordAudit(manager, { action: "CREATE", entityType: "USER", entityId: account.id, summary: `${account.displayName} kullanıcısı oluşturuldu` });
  redirect(returnTo(formData, "/transitos/settings"));
}

export async function updateAccessUser(formData: FormData) {
  const manager = await requireUserManager();
  const role = userRole(formData);
  const projectIds = formData.getAll("projectIds").map(String).filter(Boolean);
  const companyIds = ids(formData, "companyIds");
  const password = text(formData, "password");
  const account = await prisma.user.update({
    where: { id: text(formData, "id") },
    data: {
      loginId: text(formData, "loginId"),
      ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {}),
      displayName: text(formData, "displayName"),
      role,
      subcontractorId: role === UserRole.SUBCONTRACTOR ? optionalId(formData, "subcontractorId") : null,
      serviceProjects: { set: role === UserRole.SERVICE_SUPERVISOR ? projectIds.map((id) => ({ id })) : [] },
      ownerProjects: { set: [] },
      ownerCompanies: { set: role === UserRole.PROJECT_OWNER ? companyIds.map((id) => ({ id })) : [] }
    }
  });
  await recordAudit(manager, { action: "UPDATE", entityType: "USER", entityId: account.id, summary: `${account.displayName} kullanıcısının yetkileri güncellendi` });
  redirect(returnTo(formData, "/transitos/settings"));
}

export async function deleteAccessUser(formData: FormData) {
  const manager = await requireUserManager();
  const id = text(formData, "id");
  const account = await prisma.user.delete({ where: { id } });
  await recordAudit(manager, { action: "DELETE", entityType: "USER", entityId: id, summary: `${account.displayName} kullanıcısı silindi` });
  redirect(returnTo(formData, "/transitos/settings"));
}

export async function deleteSubcontractor(formData: FormData) {
  const user = await requireSubcontractorManager();
  const id = text(formData, "id");
  await prisma.user.deleteMany({ where: { subcontractorId: id } });
  await prisma.expense.deleteMany({ where: { subcontractorId: id } });
  const vehicles = await prisma.vehicle.findMany({ where: { subcontractorId: id }, select: { id: true } });
  const vehicleIds = vehicles.map((vehicle) => vehicle.id);
  await prisma.serviceAssignment.deleteMany({ where: { vehicleId: { in: vehicleIds } } });
  await prisma.driverDocument.deleteMany({ where: { vehicleId: { in: vehicleIds } } });
  await prisma.vehicle.deleteMany({ where: { subcontractorId: id } });
  const subcontractor = await prisma.subcontractor.delete({ where: { id } });
  await recordAudit(user, { action: "DELETE", entityType: "SUBCONTRACTOR", entityId: id, summary: `${subcontractor.companyName} taşeronu silindi` });
  redirect(returnTo(formData, "/transitos/subcontractors"));
}

export async function createVehicle(formData: FormData) {
  const user = await requireOperationsEditor();
  const vehicle = await prisma.vehicle.create({
    data: {
      subcontractorId: optional(formData, "subcontractorId"),
      fleetNumber: text(formData, "fleetNumber"),
      plateNumber: text(formData, "plateNumber"),
      make: optional(formData, "make"),
      model: optional(formData, "model"),
      modelYear: numberValue(formData, "modelYear") || null,
      capacity: numberValue(formData, "capacity"),
      status: recordStatus(formData, "status", RecordStatus.ACTIVE),
      driverName: optional(formData, "driverName"),
      driverPhone: formatPhoneTR(text(formData, "driverPhone")),
      fleetTrackingEnabled: formData.get("fleetTrackingEnabled") === "on"
    }
  });
  await recordAudit(user, { action: "CREATE", entityType: "VEHICLE", entityId: vehicle.id, summary: `${vehicle.plateNumber} plakalı araç eklendi` });
  redirect(returnTo(formData, "/transitos/vehicles"));
}

export async function updateVehicle(formData: FormData) {
  const user = await requireOperationsEditor();
  const id = text(formData, "id");
  await prisma.vehicle.update({
    where: { id },
    data: {
      subcontractorId: optional(formData, "subcontractorId"),
      fleetNumber: text(formData, "fleetNumber"),
      plateNumber: text(formData, "plateNumber"),
      make: optional(formData, "make"),
      model: optional(formData, "model"),
      modelYear: numberValue(formData, "modelYear") || null,
      capacity: numberValue(formData, "capacity"),
      status: recordStatus(formData, "status", RecordStatus.ACTIVE),
      driverName: optional(formData, "driverName"),
      driverPhone: formatPhoneTR(text(formData, "driverPhone")),
      fleetTrackingEnabled: formData.get("fleetTrackingEnabled") === "on"
    }
  });
  await recordAudit(user, { action: "UPDATE", entityType: "VEHICLE", entityId: id, summary: `${text(formData, "plateNumber")} plakalı araç güncellendi` });
  redirect(returnTo(formData, "/transitos/vehicles"));
}

export async function deleteVehicle(formData: FormData) {
  const user = await requireOperationsEditor();
  const id = text(formData, "id");
  await prisma.serviceAssignment.deleteMany({ where: { vehicleId: id } });
  await prisma.expense.deleteMany({ where: { vehicleId: id } });
  await prisma.driverDocument.deleteMany({ where: { vehicleId: id } });
  await prisma.vehicle.delete({ where: { id } });
  await recordAudit(user, { action: "DELETE", entityType: "VEHICLE", entityId: id, summary: "Araç kaydı silindi" });
  redirect(returnTo(formData, "/transitos/vehicles"));
}

async function companyVehicleId(formData: FormData) {
  const vehicleId = text(formData, "vehicleId");
  const vehicle = await prisma.vehicle.findFirst({
    where: { id: vehicleId, fleetTrackingEnabled: true },
    select: { id: true }
  });
  return vehicle?.id ?? null;
}

export async function createVehicleMaintenance(formData: FormData) {
  const user = await requireUserManager();
  const vehicleId = await companyVehicleId(formData);
  if (!vehicleId) redirect("/transitos/maintenance" as never);

  const maintenance = await prisma.vehicleMaintenance.create({
    data: {
      vehicleId,
      serviceProvider: text(formData, "serviceProvider"),
      maintenanceType: text(formData, "maintenanceType") || "Periyodik Bakım",
      serviceDate: dateValue(formData, "serviceDate"),
      odometerKm: Math.max(0, Math.round(numberValue(formData, "odometerKm"))),
      nextServiceDate: optionalDateValue(formData, "nextServiceDate"),
      nextServiceOdometer: numberValue(formData, "nextServiceOdometer") || null,
      invoiceNumber: optional(formData, "invoiceNumber"),
      workPerformed: text(formData, "workPerformed"),
      replacedParts: optional(formData, "replacedParts"),
      amount: moneyValue(formData, "amount"),
      notes: optional(formData, "notes")
    }
  });
  await recordAudit(user, { action: "CREATE", entityType: "MAINTENANCE", entityId: maintenance.id, summary: "Yeni araç bakım kaydı eklendi", metadata: { vehicleId, amount: Number(maintenance.amount) } });
  revalidatePath("/transitos/maintenance", "page");
  redirect(`/transitos/maintenance?vehicle=${encodeURIComponent(vehicleId)}` as never);
}

export async function updateVehicleMaintenance(formData: FormData) {
  const user = await requireUserManager();
  const id = text(formData, "id");
  const vehicleId = await companyVehicleId(formData);
  if (!vehicleId) redirect("/transitos/maintenance" as never);

  const existing = await prisma.vehicleMaintenance.findFirst({
    where: { id, vehicle: { fleetTrackingEnabled: true } },
    select: { id: true }
  });
  await recordAudit(user, { action: "UPDATE", entityType: "MAINTENANCE", entityId: id, summary: "Araç bakım kaydı güncellendi" });
  if (!existing) redirect(`/transitos/maintenance?vehicle=${encodeURIComponent(vehicleId)}` as never);

  await prisma.vehicleMaintenance.update({
    where: { id },
    data: {
      vehicleId,
      serviceProvider: text(formData, "serviceProvider"),
      maintenanceType: text(formData, "maintenanceType") || "Periyodik Bakım",
      serviceDate: dateValue(formData, "serviceDate"),
      odometerKm: Math.max(0, Math.round(numberValue(formData, "odometerKm"))),
      nextServiceDate: optionalDateValue(formData, "nextServiceDate"),
      nextServiceOdometer: numberValue(formData, "nextServiceOdometer") || null,
      invoiceNumber: optional(formData, "invoiceNumber"),
      workPerformed: text(formData, "workPerformed"),
      replacedParts: optional(formData, "replacedParts"),
      amount: moneyValue(formData, "amount"),
      notes: optional(formData, "notes")
    }
  });
  revalidatePath("/transitos/maintenance", "page");
  redirect(`/transitos/maintenance?vehicle=${encodeURIComponent(vehicleId)}` as never);
}

export async function deleteVehicleMaintenance(formData: FormData) {
  const user = await requireUserManager();
  const id = text(formData, "id");
  const record = await prisma.vehicleMaintenance.findFirst({
    where: { id, vehicle: { fleetTrackingEnabled: true } },
    select: { id: true, vehicleId: true }
  });
  if (!record) redirect("/transitos/maintenance" as never);

  await prisma.vehicleMaintenance.delete({ where: { id: record.id } });
  await recordAudit(user, { action: "DELETE", entityType: "MAINTENANCE", entityId: record.id, summary: "Araç bakım kaydı silindi" });
  revalidatePath("/transitos/maintenance", "page");
  redirect(`/transitos/maintenance?vehicle=${encodeURIComponent(record.vehicleId)}` as never);
}

export async function createProject(formData: FormData) {
  const user = await requireUserManager();
  const company = await prisma.projectCompany.findUnique({ where: { id: text(formData, "projectCompanyId") } });
  if (!company) redirect(returnTo(formData, "/transitos/projects"));
  const project = await prisma.project.create({
    data: {
      name: text(formData, "name"),
      clientCompany: company.name,
      projectCompanyId: company.id,
      personnelCount: numberValue(formData, "personnelCount"),
      status: recordStatus(formData, "status", RecordStatus.PLANNING)
    }
  });
  await recordAudit(user, { action: "CREATE", entityType: "PROJECT", entityId: project.id, summary: `${project.name} projesi eklendi` });
  redirect(returnTo(formData, "/transitos/projects"));
}

export async function updateProject(formData: FormData) {
  const user = await requireOperationsEditor();
  const projectId = text(formData, "id");
  if (!await accessibleProject(user, projectId)) redirect(returnTo(formData, "/transitos/projects"));
  const company = await prisma.projectCompany.findUnique({ where: { id: text(formData, "projectCompanyId") } });
  if (!company) redirect(returnTo(formData, "/transitos/projects"));
  await prisma.project.update({
    where: { id: projectId },
    data: {
      name: text(formData, "name"),
      clientCompany: company.name,
      projectCompanyId: company.id,
      personnelCount: numberValue(formData, "personnelCount"),
      status: recordStatus(formData, "status", RecordStatus.PLANNING)
    }
  });
  await recordAudit(user, { action: "UPDATE", entityType: "PROJECT", entityId: projectId, summary: `${text(formData, "name")} projesi güncellendi` });
  redirect(returnTo(formData, `/transitos/projects?project=${text(formData, "id")}`));
}

export async function createProjectCompany(formData: FormData) {
  const user = await requireUserManager();
  const name = text(formData, "name");
  const loginId = text(formData, "loginId");
  const password = text(formData, "password");
  const displayName = text(formData, "displayName") || name;
  if (name && loginId && password) {
    const passwordHash = await bcrypt.hash(password, 10);
    await prisma.$transaction(async (tx) => {
      const company = await tx.projectCompany.create({ data: { name } });
      await tx.user.create({
        data: {
          loginId,
          passwordHash,
          displayName,
          role: UserRole.PROJECT_OWNER,
          ownerCompanies: { connect: { id: company.id } }
        }
      });
    });
    await recordAudit(user, { action: "CREATE", entityType: "PROJECT_COMPANY", summary: `${name} proje şirketi ve giriş hesabı oluşturuldu` });
  }
  redirect(returnTo(formData, "/transitos/projects"));
}

export async function updateProjectCompany(formData: FormData) {
  const user = await requireUserManager();
  const id = text(formData, "id");
  const name = text(formData, "name");
  if (name) await prisma.$transaction([
    prisma.projectCompany.update({ where: { id }, data: { name } }),
    prisma.project.updateMany({ where: { projectCompanyId: id }, data: { clientCompany: name } })
  ]);
  await recordAudit(user, { action: "UPDATE", entityType: "PROJECT_COMPANY", entityId: id, summary: `${name} proje şirketi güncellendi` });
  redirect(returnTo(formData, "/transitos/projects"));
}

export async function deleteProjectCompany(formData: FormData) {
  const user = await requireUserManager();
  const companyId = text(formData, "id");
  const company = await prisma.projectCompany.findUnique({
    where: { id: companyId },
    select: {
      _count: { select: { projects: true } },
      ownerUsers: { select: { id: true, _count: { select: { ownerCompanies: true } } } }
    }
  });
  if (company && company._count.projects === 0) {
    await prisma.$transaction(async (tx) => {
      for (const owner of company.ownerUsers) {
        if (owner._count.ownerCompanies <= 1) await tx.user.delete({ where: { id: owner.id } });
        else await tx.user.update({ where: { id: owner.id }, data: { ownerCompanies: { disconnect: { id: companyId } } } });
      }
      await tx.projectCompany.delete({ where: { id: companyId } });
    });
    await recordAudit(user, { action: "DELETE", entityType: "PROJECT_COMPANY", entityId: companyId, summary: "Proje şirketi silindi" });
  }
  redirect(returnTo(formData, "/transitos/projects"));
}

export async function createProjectCompanyUser(formData: FormData) {
  const user = await requireUserManager();
  const companyId = text(formData, "companyId");
  const loginId = text(formData, "loginId");
  const password = text(formData, "password");
  const displayName = text(formData, "displayName");
  if (companyId && loginId && password && displayName) {
    const account = await prisma.user.create({
      data: {
        loginId,
        passwordHash: await bcrypt.hash(password, 10),
        displayName,
        role: UserRole.PROJECT_OWNER,
        ownerCompanies: { connect: { id: companyId } }
      }
    });
    await recordAudit(user, { action: "CREATE", entityType: "USER", entityId: account.id, summary: `${displayName} proje sahibi hesabı oluşturuldu` });
  }
  redirect(returnTo(formData, "/transitos/settings"));
}

export async function updateProjectCompanyUser(formData: FormData) {
  const user = await requireUserManager();
  const id = text(formData, "id");
  const companyId = text(formData, "companyId");
  const password = text(formData, "password");
  const account = await prisma.user.findFirst({
    where: { id, role: UserRole.PROJECT_OWNER, ownerCompanies: { some: { id: companyId } } },
    select: { id: true }
  });
  if (account) {
    await prisma.user.update({
      where: { id },
      data: {
        loginId: text(formData, "loginId"),
        displayName: text(formData, "displayName"),
        role: UserRole.PROJECT_OWNER,
        ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {})
      }
    });
    await recordAudit(user, { action: "UPDATE", entityType: "USER", entityId: id, summary: `${text(formData, "displayName")} proje sahibi hesabı güncellendi` });
  }
  redirect(returnTo(formData, "/transitos/settings"));
}

export async function deleteProjectCompanyUser(formData: FormData) {
  const user = await requireUserManager();
  const id = text(formData, "id");
  const companyId = text(formData, "companyId");
  const account = await prisma.user.findFirst({
    where: { id, role: UserRole.PROJECT_OWNER, ownerCompanies: { some: { id: companyId } } },
    select: { id: true, _count: { select: { ownerCompanies: true } } }
  });
  if (account) {
    if (account._count.ownerCompanies <= 1) await prisma.user.delete({ where: { id } });
    else await prisma.user.update({ where: { id }, data: { ownerCompanies: { disconnect: { id: companyId } } } });
    await recordAudit(user, { action: "DELETE", entityType: "USER", entityId: id, summary: "Proje sahibi giriş hesabı kaldırıldı" });
  }
  redirect(returnTo(formData, "/transitos/settings"));
}

export async function deleteProject(formData: FormData) {
  const user = await requireOperationsEditor();
  const projectId = text(formData, "id");
  if (!await accessibleProject(user, projectId)) redirect(returnTo(formData, "/transitos/projects"));
  await prisma.project.delete({ where: { id: projectId } });
  await recordAudit(user, { action: "DELETE", entityType: "PROJECT", entityId: projectId, summary: "Proje silindi" });
  redirect(returnTo(formData, "/transitos/projects"));
}

export async function createRoute(formData: FormData) {
  const user = await requireOperationsEditor();
  const projectId = optionalId(formData, "projectId");
  if (!projectId || !await accessibleProject(user, projectId)) redirect(returnTo(formData, "/transitos/projects"));
  const route = await prisma.serviceRoute.create({
    data: {
      projectId,
      name: text(formData, "name"),
      startPoint: text(formData, "startPoint"),
      endPoint: text(formData, "endPoint"),
      averageKilometers: 0,
      mapDistanceKm: 0,
      standardWorkDays: 0,
      defaultCarrierPricePerService: 0,
      defaultClientPricePerService: moneyValue(formData, "defaultClientPricePerService")
    }
  });
  await recordAudit(user, { action: "CREATE", entityType: "ROUTE", entityId: route.id, summary: `${route.name} güzergâhı eklendi` });
  redirect(returnTo(formData, `/transitos/projects?project=${optionalId(formData, "projectId") ?? ""}&route=${route.id}`));
}

export async function updateRoute(formData: FormData) {
  const user = await requireOperationsEditor();
  const routeId = text(formData, "id");
  if (!await accessibleRoute(user, routeId)) redirect(returnTo(formData, "/transitos/projects"));
  const route = await prisma.serviceRoute.update({
    where: { id: routeId },
    data: {
      name: text(formData, "name"),
      startPoint: text(formData, "startPoint"),
      endPoint: text(formData, "endPoint"),
      averageKilometers: 0,
      mapDistanceKm: 0,
      standardWorkDays: 0,
      defaultClientPricePerService: moneyValue(formData, "defaultClientPricePerService")
    }
  });
  await recordAudit(user, { action: "UPDATE", entityType: "ROUTE", entityId: routeId, summary: `${route.name} güzergâhı güncellendi` });
  redirect(returnTo(formData, `/transitos/projects?route=${routeId}`));
}

export async function deleteRoute(formData: FormData) {
  const user = await requireOperationsEditor();
  const routeId = text(formData, "id");
  if (!await accessibleRoute(user, routeId)) redirect(returnTo(formData, "/transitos/projects"));
  const route = await prisma.serviceRoute.delete({ where: { id: routeId } });
  await recordAudit(user, { action: "DELETE", entityType: "ROUTE", entityId: routeId, summary: `${route.name} güzergâhı silindi` });
  redirect(returnTo(formData, "/transitos/projects"));
}

export async function createAssignment(formData: FormData) {
  const user = await requireOperationsEditor();
  const serviceDate = dateValue(formData, "serviceDate");
  const routeId = text(formData, "routeId");
  const vehicleId = text(formData, "vehicleId");
  const [route, vehicle] = await Promise.all([accessibleRoute(user, routeId), accessibleVehicle(user, vehicleId)]);
  if (!route || !vehicle) redirect(returnTo(formData, "/transitos/projects"));
  const assignment = await prisma.serviceAssignment.create({
    data: {
      seriesId: randomUUID(),
      projectId: route.projectId,
      routeId,
      vehicleId,
      serviceDate,
      serviceTime: timeValue(serviceDate, text(formData, "serviceTime") || "07:30"),
      direction: serviceDirection(formData),
      serviceCount: 1,
      kilometers: 0,
      pricePerService: moneyValue(formData, "pricePerService"),
      clientPricePerService: route.defaultClientPricePerService,
      monthKey: monthKey(serviceDate)
    }
  });
  await recordAudit(user, { action: "CREATE", entityType: "ASSIGNMENT", entityId: assignment.id, summary: "Güzergâha servis eklendi", metadata: { routeId, vehicleId, serviceDate: dateKey(serviceDate) } });
  revalidatePath("/transitos/projects", "page");
  redirect(returnTo(formData, `/transitos/projects?project=${optionalId(formData, "projectId") ?? ""}&route=${text(formData, "routeId")}`));
}

export async function updateAssignment(formData: FormData) {
  const user = await requireOperationsEditor();
  const serviceDate = dateValue(formData, "serviceDate");
  const routeId = text(formData, "routeId");
  const assignmentId = text(formData, "id");
  const vehicleId = text(formData, "vehicleId");
  const [route, vehicle, assignment] = await Promise.all([
    accessibleRoute(user, routeId),
    accessibleVehicle(user, vehicleId),
    prisma.serviceAssignment.findFirst({ where: { AND: [{ id: assignmentId }, assignmentAccessWhere(user)] }, select: { id: true } })
  ]);
  if (!route || !vehicle || !assignment) redirect(returnTo(formData, "/transitos/projects"));

  await prisma.serviceAssignment.update({
    where: { id: assignmentId },
    data: {
      projectId: route.projectId,
      routeId,
      vehicleId,
      serviceDate,
      serviceTime: timeValue(serviceDate, text(formData, "serviceTime") || "07:30"),
      direction: serviceDirection(formData),
      serviceCount: 1,
      kilometers: 0,
      pricePerService: moneyValue(formData, "pricePerService"),
      clientPricePerService: route.defaultClientPricePerService,
      monthKey: monthKey(serviceDate)
    }
  });
  await recordAudit(user, { action: "UPDATE", entityType: "ASSIGNMENT", entityId: assignmentId, summary: "Servis planı güncellendi", metadata: { routeId, vehicleId, serviceDate: dateKey(serviceDate) } });
  revalidatePath("/transitos/projects", "page");
  redirect(returnTo(formData, `/transitos/projects?project=${optionalId(formData, "projectId") ?? ""}&route=${routeId}`));
}

export async function createBulkAssignments(formData: FormData) {
  const user = await requireOperationsEditor();
  const selectedDates = formData.getAll("serviceDates").map(String).filter(Boolean);
  const startDate = dateValue(formData, "startDate");
  const endDate = dateValue(formData, "endDate");
  const weekdays = new Set(formData.getAll("weekdays").map(String));
  const records = [];
  const seriesId = randomUUID();
  const submissionKey = text(formData, "submissionKey") || randomUUID();
  const dates = selectedDates.length ? selectedDates.map((value) => new Date(`${value}T12:00:00`)) : [];
  const routeId = text(formData, "routeId");
  const vehicleId = text(formData, "vehicleId");
  const [route, vehicle] = await Promise.all([accessibleRoute(user, routeId), accessibleVehicle(user, vehicleId)]);
  if (!route || !vehicle) redirect(returnTo(formData, "/transitos/projects"));

  if (!dates.length) {
    const cursor = new Date(startDate);
    while (cursor <= endDate) {
      const mondayBasedWeekday = String(((cursor.getDay() + 6) % 7) + 1);
      if (weekdays.has(mondayBasedWeekday)) {
        dates.push(new Date(cursor));
      }
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  if (!dates.length) throw new Error("En az bir servis günü seçilmelidir.");

  for (const serviceDate of dates) {
      records.push({
        seriesId,
        submissionKey,
        projectId: route.projectId,
        routeId,
        vehicleId,
        serviceDate,
        serviceTime: timeValue(serviceDate, text(formData, "serviceTime") || "07:30"),
        direction: serviceDirection(formData),
        serviceCount: 1,
        kilometers: 0,
        pricePerService: moneyValue(formData, "pricePerService"),
        clientPricePerService: route.defaultClientPricePerService,
        monthKey: monthKey(serviceDate)
      });
  }

  if (records.length) {
    await prisma.serviceAssignment.createMany({ data: records, skipDuplicates: true });
  }
  await recordAudit(user, { action: "CREATE", entityType: "ASSIGNMENT", entityId: seriesId, summary: `${records.length} günlük servis planı oluşturuldu`, metadata: { routeId, vehicleId, recordCount: records.length } });
  revalidatePath("/transitos/projects", "page");
}

export async function copyPreviousMonthAssignments(formData: FormData) {
  const user = await requireOperationsEditor();
  const routeId = text(formData, "routeId");
  const route = await accessibleRoute(user, routeId);
  if (!route) redirect(returnTo(formData, "/transitos/projects"));
  const selectedSourceIds = ids(formData, "sourceAssignmentIds");
  if (!selectedSourceIds.length) throw new Error("Aktarılacak servis seçilmedi.");
  const allowRouteSlotConflicts = text(formData, "conflictPolicy") === "include-route-slots";
  const target = periodFromMonthKey(text(formData, "targetMonth"));
  const previousEnd = new Date(target.startDate.getTime() - 1);
  const previousStart = new Date(previousEnd.getFullYear(), previousEnd.getMonth(), 1, 0, 0, 0, 0);
  const [source, existing] = await Promise.all([
    prisma.serviceAssignment.findMany({
      where: {
        routeId,
        serviceDate: { gte: previousStart, lte: previousEnd },
      },
      orderBy: [{ serviceDate: "asc" }, { serviceTime: "asc" }]
    }),
    prisma.serviceAssignment.findMany({
      where: { serviceDate: { gte: target.startDate, lte: target.endDate } },
      select: { routeId: true, serviceDate: true, serviceTime: true, vehicleId: true, direction: true }
    })
  ]);

  const existingKeys = new Set(existing.map((item) => `${item.routeId}|${dateKey(item.serviceDate)}|${item.vehicleId}|${item.direction}|${item.serviceTime.getHours()}:${item.serviceTime.getMinutes()}`));
  const occupiedVehicleSlots = new Set(existing.map((item) => `${dateKey(item.serviceDate)}|${item.vehicleId}|${item.serviceTime.getHours()}:${item.serviceTime.getMinutes()}`));
  const occupiedRouteSlots = new Set(existing.map((item) => `${dateKey(item.serviceDate)}|${item.routeId}|${item.serviceTime.getHours()}:${item.serviceTime.getMinutes()}`));
  const seriesIds = new Map<string, string>();
  const records: Prisma.ServiceAssignmentCreateManyInput[] = [];

  const plan=buildMonthlyTransferPlan(source,target.startDate.getFullYear(),target.startDate.getMonth());
  for (const candidate of plan) {
    const {assignment:item,targetDate:serviceDate}=candidate;
    if(!selectedSourceIds.includes(candidate.selectionKey) && !(selectedSourceIds.includes(item.id)&&!candidate.repeated))continue;
    const serviceTime = new Date(serviceDate);
    serviceTime.setHours(item.serviceTime.getHours(), item.serviceTime.getMinutes(), 0, 0);
    const key = `${routeId}|${dateKey(serviceDate)}|${item.vehicleId}|${item.direction}|${serviceTime.getHours()}:${serviceTime.getMinutes()}`;
    if (existingKeys.has(key)) continue;
    const vehicleSlotKey = `${dateKey(serviceDate)}|${item.vehicleId}|${serviceTime.getHours()}:${serviceTime.getMinutes()}`;
    const vehicleConflict = occupiedVehicleSlots.has(vehicleSlotKey);
    const routeSlotConflict = occupiedRouteSlots.has(`${dateKey(serviceDate)}|${routeId}|${serviceTime.getHours()}:${serviceTime.getMinutes()}`);
    if (vehicleConflict || (routeSlotConflict && !allowRouteSlotConflicts)) continue;
    const sourceSeries = item.seriesId ?? item.id;
    if (!seriesIds.has(sourceSeries)) seriesIds.set(sourceSeries, randomUUID());
    records.push({
      seriesId: seriesIds.get(sourceSeries),
      submissionKey: candidate.repeated ? `monthly-transfer:${routeId}:${target.monthKey}:${item.id}:${dateKey(serviceDate)}` : `monthly-transfer:${routeId}:${target.monthKey}:${item.id}`,
      projectId: route.projectId,
      routeId,
      vehicleId: item.vehicleId,
      serviceDate,
      serviceTime,
      direction: item.direction,
      serviceCount: 1,
      kilometers: item.kilometers,
      pricePerService: item.pricePerService,
      clientPricePerService: item.clientPricePerService,
      monthKey: target.monthKey
    });
    existingKeys.add(key);
    occupiedVehicleSlots.add(vehicleSlotKey);
    occupiedRouteSlots.add(`${dateKey(serviceDate)}|${routeId}|${serviceTime.getHours()}:${serviceTime.getMinutes()}`);
  }

  if (records.length) await prisma.serviceAssignment.createMany({ data: records, skipDuplicates: true });
  await recordAudit(user, { action: "TRANSFER", entityType: "ASSIGNMENT", entityId: routeId, summary: `${records.length} servis önceki aydan ${target.monthKey} dönemine aktarıldı`, metadata: { routeId, recordCount: records.length, targetMonth: target.monthKey } });
  revalidatePath("/transitos/projects", "page");
}

export async function updateAssignmentGroup(formData: FormData) {
  const user = await requireOperationsEditor();
  const assignmentIds = ids(formData, "assignmentIds");
  const routeId = text(formData, "routeId");
  const fallbackUrl = `/transitos/projects?project=${optionalId(formData, "projectId") ?? ""}&route=${routeId}`;

  if (!assignmentIds.length || !routeId) {
    redirect(returnTo(formData, fallbackUrl));
  }

  const route = await accessibleRoute(user, routeId);
  if (!route) redirect(returnTo(formData, "/transitos/projects"));
  const existingAssignments = await prisma.serviceAssignment.findMany({
    where: {
      AND: [{ id: { in: assignmentIds }, routeId }, assignmentAccessWhere(user)]
    },
    orderBy: [{ serviceDate: "asc" }, { serviceTime: "asc" }]
  });

  if (!existingAssignments.length) {
    redirect(returnTo(formData, fallbackUrl));
  }

  const selectedDates = Array.from(new Set(formData.getAll("serviceDates").map(String).filter(Boolean))).sort();
  if (!selectedDates.length) throw new Error("Servis grubunda en az bir gün seçili olmalıdır.");
  const dateValues = selectedDates;
  const targetDateSet = new Set(dateValues);
  const existingByDate = new Map<string, typeof existingAssignments[number]>();
  const duplicateIds = new Set<string>();

  for (const assignment of existingAssignments) {
    const key = dateKey(assignment.serviceDate);
    if (existingByDate.has(key)) {
      duplicateIds.add(assignment.id);
    } else {
      existingByDate.set(key, assignment);
    }
  }

  const deleteIds = existingAssignments
    .filter((assignment) => !targetDateSet.has(dateKey(assignment.serviceDate)) || duplicateIds.has(assignment.id))
    .map((assignment) => assignment.id);
  const updates: Prisma.PrismaPromise<unknown>[] = [];
  const creates: Prisma.ServiceAssignmentCreateManyInput[] = [];
  const seriesId = existingAssignments.find((assignment) => assignment.seriesId)?.seriesId ?? randomUUID();
  const clientPricePerService = existingAssignments[0]?.clientPricePerService ?? route?.defaultClientPricePerService ?? 0;

  for (const value of dateValues) {
      const serviceDate = new Date(`${value}T12:00:00`);
      const current = existingByDate.get(value);
      const data = {
        seriesId,
        projectId: route.projectId,
        routeId,
        vehicleId: text(formData, "vehicleId"),
        serviceDate,
        serviceTime: timeValue(serviceDate, text(formData, "serviceTime") || "07:30"),
        direction: serviceDirection(formData),
        serviceCount: 1,
        kilometers: 0,
        pricePerService: moneyValue(formData, "pricePerService"),
        clientPricePerService,
        monthKey: monthKey(serviceDate)
      };

      if (current && targetDateSet.has(value) && !duplicateIds.has(current.id)) {
        updates.push(prisma.serviceAssignment.update({
          where: { id: current.id },
          data
        }));
      } else {
        creates.push(data);
      }
  }

  await prisma.$transaction([
    ...(deleteIds.length ? [prisma.serviceAssignment.deleteMany({ where: { id: { in: deleteIds } } })] : []),
    ...updates,
    ...(creates.length ? [prisma.serviceAssignment.createMany({ data: creates })] : [])
  ]);
  await recordAudit(user, { action: "UPDATE", entityType: "ASSIGNMENT", entityId: seriesId, summary: `Servis grubu ${dateValues.length} gün olacak şekilde güncellendi`, metadata: { routeId, updated: updates.length, created: creates.length, deleted: deleteIds.length } });
  revalidatePath("/transitos/projects", "page");
}

export async function deleteAssignmentGroup(formData: FormData) {
  const user = await requireOperationsEditor();
  const assignmentIds = ids(formData, "assignmentIds");

  if (assignmentIds.length) {
    await prisma.serviceAssignment.deleteMany({
      where: { AND: [{ id: { in: assignmentIds } }, assignmentAccessWhere(user)] }
    });
    await recordAudit(user, { action: "DELETE", entityType: "ASSIGNMENT", summary: `${assignmentIds.length} kayıttan oluşan servis grubu silindi`, metadata: { assignmentIds } });
  }
  revalidatePath("/transitos/projects", "page");
  redirect(returnTo(formData, "/transitos/projects"));
}

export async function createOneOffJob(formData: FormData) {
  const user = await requireUserManager();
  const serviceDate = dateValue(formData, "serviceDate");
  const route = await prisma.serviceRoute.create({
    data: {
      projectId: null,
      name: text(formData, "name") || "Tek seferlik iş",
      startPoint: text(formData, "startPoint"),
      endPoint: text(formData, "endPoint"),
      averageKilometers: 0,
      mapDistanceKm: 0,
      standardWorkDays: 0,
      defaultCarrierPricePerService: moneyValue(formData, "pricePerService"),
      defaultClientPricePerService: moneyValue(formData, "clientPricePerService")
    }
  });

  const assignment = await prisma.serviceAssignment.create({
    data: {
      seriesId: randomUUID(),
      projectId: null,
      routeId: route.id,
      vehicleId: text(formData, "vehicleId"),
      serviceDate,
      serviceTime: timeValue(serviceDate, text(formData, "serviceTime") || "07:30"),
      direction: ServiceDirection.ONE_OFF,
      serviceCount: 1,
      kilometers: 0,
      pricePerService: moneyValue(formData, "pricePerService"),
      clientPricePerService: moneyValue(formData, "clientPricePerService"),
      monthKey: monthKey(serviceDate)
    }
  });
  await recordAudit(user, { action: "CREATE", entityType: "ONE_OFF_JOB", entityId: assignment.id, summary: `${route.name} tek seferlik işi eklendi` });
  revalidatePath("/transitos/projects", "page");
  redirect(returnTo(formData, "/transitos/projects"));
}

export async function updateOneOffJob(formData: FormData) {
  const user = await requireUserManager();
  const serviceDate = dateValue(formData, "serviceDate");
  const assignmentId = text(formData, "assignmentId");

  await prisma.serviceRoute.update({
    where: { id: text(formData, "routeId") },
    data: {
      projectId: null,
      name: text(formData, "name") || "Tek seferlik iş",
      startPoint: text(formData, "startPoint"),
      endPoint: text(formData, "endPoint"),
      averageKilometers: 0,
      mapDistanceKm: 0,
      standardWorkDays: 0,
      defaultCarrierPricePerService: moneyValue(formData, "pricePerService"),
      defaultClientPricePerService: moneyValue(formData, "clientPricePerService")
    }
  });

  if (assignmentId) {
    await prisma.serviceAssignment.update({
      where: { id: assignmentId },
      data: {
        projectId: null,
        vehicleId: text(formData, "vehicleId"),
        serviceDate,
        serviceTime: timeValue(serviceDate, text(formData, "serviceTime") || "07:30"),
        direction: ServiceDirection.ONE_OFF,
        serviceCount: 1,
        kilometers: 0,
        pricePerService: moneyValue(formData, "pricePerService"),
        clientPricePerService: moneyValue(formData, "clientPricePerService"),
        monthKey: monthKey(serviceDate)
      }
    });
  }
  await recordAudit(user, { action: "UPDATE", entityType: "ONE_OFF_JOB", entityId: assignmentId, summary: `${text(formData, "name") || "Tek seferlik iş"} güncellendi` });
  revalidatePath("/transitos/projects", "page");
  redirect(returnTo(formData, "/transitos/projects"));
}

export async function deleteOneOffJob(formData: FormData) {
  const user = await requireUserManager();
  const routeId = text(formData, "routeId");
  const route = await prisma.serviceRoute.delete({ where: { id: routeId } });
  await recordAudit(user, { action: "DELETE", entityType: "ONE_OFF_JOB", entityId: routeId, summary: `${route.name} tek seferlik işi silindi` });
  revalidatePath("/transitos/projects", "page");
  redirect(returnTo(formData, "/transitos/projects"));
}

export async function deleteAssignment(formData: FormData) {
  const user = await requireOperationsEditor();
  const id = text(formData, "id");
  const assignment = await prisma.serviceAssignment.findFirst({
    where: { AND: [{ id }, assignmentAccessWhere(user)] },
    select: { id: true }
  });
  if (assignment) await prisma.serviceAssignment.delete({ where: { id: assignment.id } });
  if (assignment) await recordAudit(user, { action: "DELETE", entityType: "ASSIGNMENT", entityId: assignment.id, summary: "Servis kaydı silindi" });
  revalidatePath("/transitos/projects", "page");
  redirect(returnTo(formData, "/transitos/projects"));
}

export async function issueSubcontractorEarningDocument(formData: FormData) {
  const user = await currentSessionUser();
  if (!isManager(user) && !isServiceSupervisor(user)) {
    redirect("/transitos/earnings");
  }

  const subcontractorId = text(formData, "subcontractorId");
  const period = periodFromMonthKey(text(formData, "monthKey"));
  const completedUntil = new Date(Math.min(period.endDate.getTime(), endOfToday().getTime()));
  const selectedAssignmentIds = ids(formData, "assignmentIds");
  const selectedExpenseIds = ids(formData, "expenseIds");
  const manualServiceSelection = text(formData, "serviceSelectionMode") === "manual";
  const manualExpenseSelection = text(formData, "expenseSelectionMode") === "manual";

  const [subcontractor, assignments, expenses] = await Promise.all([
    prisma.subcontractor.findUnique({ where: { id: subcontractorId } }),
    prisma.serviceAssignment.findMany({
      where: {
        serviceDate: { gte: period.startDate, lte: completedUntil },
        vehicle: { subcontractorId },
        ...(manualServiceSelection ? { id: { in: selectedAssignmentIds.length ? selectedAssignmentIds : ["__none__"] } } : {})
      },
      include: { route: true, project: true, vehicle: true },
      orderBy: [{ serviceDate: "asc" }, { serviceTime: "asc" }]
    }),
    prisma.expense.findMany({
      where: {
        subcontractorId,
        expenseDate: { gte: period.startDate, lte: period.endDate },
        ...(manualExpenseSelection ? { id: { in: selectedExpenseIds.length ? selectedExpenseIds : ["__none__"] } } : {})
      },
      include: { vehicle: true },
      orderBy: { expenseDate: "asc" }
    })
  ]);

  if (!subcontractor) {
    redirect(returnTo(formData, "/transitos/earnings"));
  }

  const grossAmount = assignments.reduce((sum, item) => sum + Number(item.pricePerService) * item.serviceCount, 0);
  const expenseAmount = expenses.reduce((sum, item) => sum + Number(item.amount), 0);
  const netAmount = grossAmount - expenseAmount;

  await prisma.financialDocument.deleteMany({
    where: {
      type: FinancialDocumentType.SUBCONTRACTOR_EARNING,
      monthKey: period.monthKey,
      subcontractorId
    }
  });

  const document = await prisma.financialDocument.create({
    data: {
      type: FinancialDocumentType.SUBCONTRACTOR_EARNING,
      monthKey: period.monthKey,
      periodStart: period.startDate,
      periodEnd: period.endDate,
      subcontractorId,
      createdByUserId: persistedUserId(user),
      grossAmount,
      expenseAmount,
      netAmount,
      notes: text(formData, "notes") || null,
      lines: {
        create: [
          ...assignments.map((item) => ({
            kind: FinancialDocumentLineKind.SERVICE,
            serviceAssignmentId: item.id,
            serviceDate: item.serviceDate,
            title: `${item.route.name} · ${serviceDirectionTitle(item.direction)}`,
            description: `${item.vehicle.fleetNumber} · ${item.vehicle.plateNumber}`,
            projectName: item.project?.name ?? "Tek seferlik iş",
            routeName: item.route.name,
            vehicleName: `${item.vehicle.fleetNumber} · ${item.vehicle.plateNumber}`,
            serviceType: serviceDirectionTitle(item.direction),
            serviceCount: item.serviceCount,
            unitPrice: Number(item.pricePerService),
            amount: Number(item.pricePerService) * item.serviceCount
          })),
          ...expenses.map((item) => ({
            kind: FinancialDocumentLineKind.EXPENSE,
            expenseId: item.id,
            serviceDate: item.expenseDate,
            title: expenseCategoryTitle(item.category),
            description: item.notes ?? null,
            vehicleName: item.vehicle ? `${item.vehicle.fleetNumber} · ${item.vehicle.plateNumber}` : "Genel",
            serviceCount: 0,
            unitPrice: Number(item.amount),
            amount: Number(item.amount)
          }))
        ]
      }
    }
  });
  await recordAudit(user, { action: "ISSUE", entityType: "SUBCONTRACTOR_EARNING", entityId: document.id, summary: `${subcontractor.companyName} için ${period.monthKey} hakedişi kesildi`, metadata: { netAmount } });
  redirect(returnTo(formData, `/transitos/earnings?month=${period.monthKey}`));
}

export async function issueProjectInvoiceDocument(formData: FormData) {
  const user = await currentSessionUser();
  if (!isManager(user)) {
    redirect("/transitos/earnings");
  }

  const projectCompanyId = text(formData, "projectCompanyId");
  const period = periodFromMonthKey(text(formData, "monthKey"));
  const completedUntil = new Date(Math.min(period.endDate.getTime(), endOfToday().getTime()));
  const selectedAssignmentIds = ids(formData, "assignmentIds");
  const manualServiceSelection = text(formData, "serviceSelectionMode") === "manual";

  const [company, assignments] = await Promise.all([
    prisma.projectCompany.findUnique({ where: { id: projectCompanyId } }),
    prisma.serviceAssignment.findMany({
      where: {
        project: { projectCompanyId },
        serviceDate: { gte: period.startDate, lte: completedUntil },
        ...(manualServiceSelection ? { id: { in: selectedAssignmentIds.length ? selectedAssignmentIds : ["__none__"] } } : {})
      },
      include: { route: true, vehicle: true, project: true },
      orderBy: [{ serviceDate: "asc" }, { serviceTime: "asc" }]
    })
  ]);

  if (!company) {
    redirect(returnTo(formData, "/transitos/earnings"));
  }

  const grossAmount = assignments.reduce((sum, item) => sum + Number(item.clientPricePerService) * item.serviceCount, 0);

  await prisma.financialDocument.deleteMany({
    where: {
      type: FinancialDocumentType.PROJECT_INVOICE,
      monthKey: period.monthKey,
      OR: [
        { projectCompanyId },
        { project: { projectCompanyId } }
      ]
    }
  });

  const document = await prisma.financialDocument.create({
    data: {
      type: FinancialDocumentType.PROJECT_INVOICE,
      monthKey: period.monthKey,
      periodStart: period.startDate,
      periodEnd: period.endDate,
      projectCompanyId,
      createdByUserId: persistedUserId(user),
      grossAmount,
      expenseAmount: 0,
      netAmount: grossAmount,
      notes: text(formData, "notes") || null,
      lines: {
        create: assignments.map((item) => ({
          kind: FinancialDocumentLineKind.SERVICE,
          serviceAssignmentId: item.id,
          serviceDate: item.serviceDate,
          title: `${item.route.name} · ${serviceDirectionTitle(item.direction)}`,
          description: `${item.vehicle.fleetNumber} · ${item.vehicle.plateNumber}`,
          projectName: item.project?.name ?? "Proje",
          routeName: item.route.name,
          vehicleName: `${item.vehicle.fleetNumber} · ${item.vehicle.plateNumber}`,
          serviceType: serviceDirectionTitle(item.direction),
          serviceCount: item.serviceCount,
          unitPrice: Number(item.clientPricePerService),
          amount: Number(item.clientPricePerService) * item.serviceCount
        }))
      }
    }
  });
  await recordAudit(user, { action: "ISSUE", entityType: "PROJECT_INVOICE", entityId: document.id, summary: `${company.name} için ${period.monthKey} toplu faturası kesildi`, metadata: { grossAmount } });
  redirect(returnTo(formData, `/transitos/earnings?month=${period.monthKey}`));
}

export async function cancelSubcontractorEarningDocument(formData: FormData) {
  const user = await currentSessionUser();
  if (!isManager(user) && !isServiceSupervisor(user)) {
    redirect("/transitos/earnings");
  }

  const documentId = text(formData, "documentId");
  await prisma.financialDocument.deleteMany({
    where: {
      id: documentId,
      type: FinancialDocumentType.SUBCONTRACTOR_EARNING
    }
  });
  await recordAudit(user, { action: "CANCEL", entityType: "SUBCONTRACTOR_EARNING", entityId: documentId, summary: "Taşeron hakedişi düzenleme için iptal edildi" });
  redirect(returnTo(formData, "/transitos/earnings"));
}

export async function cancelProjectInvoiceDocument(formData: FormData) {
  const user = await currentSessionUser();
  if (!isManager(user)) {
    redirect("/transitos/earnings");
  }

  const documentId = text(formData, "documentId");
  await prisma.financialDocument.deleteMany({
    where: {
      id: documentId,
      type: FinancialDocumentType.PROJECT_INVOICE
    }
  });
  await recordAudit(user, { action: "CANCEL", entityType: "PROJECT_INVOICE", entityId: documentId, summary: "Proje şirketi faturası düzenleme için iptal edildi" });
  redirect(returnTo(formData, "/transitos/earnings"));
}

async function expenseCalculation(formData:FormData,subcontractorId:string,vehicleId:string|null,date:Date){
  if(text(formData,"amountMode")!=="percentage")return {amount:moneyValue(formData,"amount"),notes:optional(formData,"notes")};
  if(optionalId(formData,"vehicleId")&&!vehicleId)throw new Error("Araç seçilen taşerona ait değil.");
  const gross=await expenseGrossBasis(subcontractorId,vehicleId,date);
  if(gross.lte(0))throw new Error("Seçilen ay ve araç kapsamında brüt hakediş bulunmuyor.");
  const amount=percentageExpenseAmount(gross,text(formData,"percentageRate"));
  if(amount.lte(0))throw new Error("Hesaplanan gider en az 0,01 TL olmalıdır.");
  const explanation=`Yüzde gider hesabı: %${text(formData,"percentageRate")} × ${gross.toFixed(2)} TL brüt = ${amount.toFixed(2)} TL (${monthKey(date)}; ${vehicleId?"seçili araç":"taşeron geneli"}; kayıt anında sabit).`;
  const notes=(optional(formData,"notes")||"").split("\n").filter(line=>!line.startsWith("Yüzde gider hesabı:")).join("\n");
  return {amount,notes:[explanation,notes].filter(Boolean).join("\n")};
}

export async function createExpense(formData: FormData) {
  const user = await requireUserManager();
  const expenseDate = dateValue(formData, "expenseDate");
  const subcontractorId = text(formData, "subcontractorId");
  const vehicleId = await expenseVehicleId(subcontractorId, optionalId(formData, "vehicleId"));
  const calculation=await expenseCalculation(formData,subcontractorId,vehicleId,expenseDate);
  const expense = await prisma.expense.create({
    data: {
      subcontractorId,
      vehicleId,
      category: expenseCategory(formData),
      amount: calculation.amount,
      expenseDate,
      monthKey: monthKey(expenseDate),
      notes: calculation.notes
    }
  });
  await recordAudit(user, { action: "CREATE", entityType: "EXPENSE", entityId: expense.id, summary: `${monthKey(expenseDate)} dönemine yeni gider eklendi`, metadata: { amount: Number(expense.amount) } });
  redirect(returnTo(formData, "/transitos/expenses"));
}

export async function updateExpense(formData: FormData) {
  const user = await requireUserManager();
  const expenseDate = dateValue(formData, "expenseDate");
  const subcontractorId = text(formData, "subcontractorId");
  const vehicleId = await expenseVehicleId(subcontractorId, optionalId(formData, "vehicleId"));
  const calculation=await expenseCalculation(formData,subcontractorId,vehicleId,expenseDate);
  await prisma.expense.update({
    where: { id: text(formData, "id") },
    data: {
      subcontractorId,
      vehicleId,
      category: expenseCategory(formData),
      amount: calculation.amount,
      expenseDate,
      monthKey: monthKey(expenseDate),
      notes: calculation.notes
    }
  });
  await recordAudit(user, { action: "UPDATE", entityType: "EXPENSE", entityId: text(formData, "id"), summary: "Gider kaydı güncellendi" });
  redirect(returnTo(formData, "/transitos/expenses"));
}

export async function deleteExpense(formData: FormData) {
  const user = await requireUserManager();
  const id = text(formData, "id");
  await prisma.expense.delete({ where: { id } });
  await recordAudit(user, { action: "DELETE", entityType: "EXPENSE", entityId: id, summary: "Gider kaydı silindi" });
  redirect(returnTo(formData, "/transitos/expenses"));
}

export async function createDriverDocument(formData: FormData) {
  const user = await requireOperationsEditor();
  const vehicleId = text(formData, "vehicleId");
  const fileUrl = text(formData, "fileUrl");
  if (!fileUrl) {
    redirect(returnTo(formData, "/transitos/drivers"));
  }
  const document = await prisma.driverDocument.create({
    data: {
      vehicleId,
      title: text(formData, "title") || "Sürücü / araç evrakı",
      fileUrl
    }
  });
  await recordAudit(user, { action: "CREATE", entityType: "DRIVER_DOCUMENT", entityId: document.id, summary: `${document.title} belgesi eklendi` });
  redirect(returnTo(formData, "/transitos/drivers"));
}

export async function deleteDriverDocument(formData: FormData) {
  const user = await requireOperationsEditor();
  const id = text(formData, "id");
  const document = await prisma.driverDocument.delete({ where: { id } });
  await recordAudit(user, { action: "DELETE", entityType: "DRIVER_DOCUMENT", entityId: id, summary: `${document.title} belgesi silindi` });
  redirect(returnTo(formData, "/transitos/drivers"));
}

export async function submitVehicleSurvey(formData: FormData) {
  const vehicleId = text(formData, "vehicleId");
  const routeId = optionalId(formData, "routeId");
  const deviceKey = text(formData, "deviceKey") || "unknown-device";
  const journeyDate = dateValue(formData, "journeyDate");
  const passengerName = text(formData, "passengerName");
  const passengerPhoneRaw = text(formData, "passengerPhone");
  const passengerPhone = formatPhoneTR(passengerPhoneRaw);
  const passengerPhoneDigits = normalizePhoneDigitsTR(passengerPhoneRaw);
  const passengerEmail = optional(formData, "passengerEmail");
  const favoriteTopics = formData.getAll("favoriteTopics").map(String).filter(Boolean);
  const ratings = {
    courtesyRating: ratingValue(formData, "courtesyRating"),
    safetyRating: ratingValue(formData, "safetyRating"),
    cleanlinessRating: ratingValue(formData, "cleanlinessRating"),
    comfortRating: ratingValue(formData, "comfortRating"),
    punctualityRating: ratingValue(formData, "punctualityRating"),
    trustRating: ratingValue(formData, "trustRating"),
    satisfactionRating: ratingValue(formData, "satisfactionRating"),
    recommendationRating: ratingValue(formData, "recommendationRating")
  };

  const ratingValues = Object.values(ratings);
  if (!vehicleId || !passengerName || passengerPhoneDigits.length !== 10 || ratingValues.some((value) => value < 1 || value > 5)) {
    redirectSurvey(vehicleId || "eksik", "missing");
  }

  const lowScoreExplanation = optional(formData, "lowScoreExplanation");
  if (ratingValues.some((value) => value <= 2) && !lowScoreExplanation) {
    redirectSurvey(vehicleId, "low-score");
  }

  const [vehicle, route] = await Promise.all([
    prisma.vehicle.findUnique({
      where: { id: vehicleId },
      select: {
        id: true,
        fleetNumber: true,
        plateNumber: true,
        driverName: true,
        driverPhone: true
      }
    }),
    routeId
      ? prisma.serviceRoute.findUnique({
          where: { id: routeId },
          include: { project: true }
        })
      : Promise.resolve(null)
  ]);

  if (!vehicle) {
    redirectSurvey(vehicleId, "not-found");
  }

  const averageRating = ratingValues.reduce((sum, value) => sum + value, 0) / ratingValues.length;
  const serviceLineLabel = route
    ? `${route.project?.name ?? route.project?.clientCompany ?? "Tek seferlik iş"} - ${route.name}`
    : text(formData, "serviceLineLabel") || "Servis hattı seçilmedi";

  try {
    await prisma.vehicleSurveyResponse.create({
      data: {
        vehicleId,
        routeId: route?.id ?? null,
        projectId: route?.projectId ?? null,
        vehicleFleetNumber: vehicle.fleetNumber,
        vehiclePlateNumber: vehicle.plateNumber,
        driverName: vehicle.driverName,
        driverPhone: vehicle.driverPhone,
        passengerName,
        passengerPhone,
        passengerEmail,
        serviceLineLabel,
        journeyDate,
        deviceKey,
        ...ratings,
        favoriteTopics,
        comments: optional(formData, "comments"),
        lowScoreExplanation,
        averageRating
      }
    });
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && (error as { code?: string }).code === "P2002") {
      redirectSurvey(vehicleId, "already");
    }
    throw error;
  }
  redirectSurvey(vehicleId, "thanks");
}

export async function deleteVehicleSurveyResponse(formData: FormData) {
  await requireOperationsEditor();
  const user = await currentSessionUser();
  if (!isManager(user) && !isServiceSupervisor(user)) {
    redirect("/transitos/surveys" as never);
  }

  const id = text(formData, "id");
  await prisma.vehicleSurveyResponse.delete({
    where: { id }
  });
  await recordAudit(user, { action: "DELETE", entityType: "SURVEY", entityId: id, summary: "Anket yanıtı silindi" });
  redirect(returnTo(formData, "/transitos/surveys"));
}

export async function createStop(formData: FormData) {
  const user = await requireOperationsEditor();
  const routeId = text(formData, "routeId");
  if (!await accessibleRoute(user, routeId)) redirect(returnTo(formData, "/transitos/projects"));
  const stop = await prisma.routeStop.create({
    data: {
      routeId,
      title: text(formData, "title"),
      latitude: numberValue(formData, "latitude"),
      longitude: numberValue(formData, "longitude"),
      order: numberValue(formData, "order")
    }
  });
  await recordAudit(user, { action: "CREATE", entityType: "ROUTE_STOP", entityId: stop.id, summary: `${stop.title} durağı eklendi` });
  redirect(returnTo(formData, "/transitos/projects"));
}

export async function deleteStop(formData: FormData) {
  const user = await requireOperationsEditor();
  const id = text(formData, "id");
  const stop = await prisma.routeStop.findFirst({
    where: { id, route: routeAccessWhere(user) },
    select: { id: true }
  });
  if (stop) await prisma.routeStop.delete({ where: { id: stop.id } });
  if (stop) await recordAudit(user, { action: "DELETE", entityType: "ROUTE_STOP", entityId: stop.id, summary: "Güzergâh durağı silindi" });
  redirect(returnTo(formData, "/transitos/projects"));
}
