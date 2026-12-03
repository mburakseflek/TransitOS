import { cookies } from "next/headers";
import { AlertTriangle, CheckCircle2, ChevronDown, Clock3, Copy, MoreHorizontal, Pencil, Plus, Settings2, ShieldCheck, Trash2 } from "lucide-react";
import { AppShell, DeleteButton, Field, FormSection, ModalAction, SubmitButton } from "@/app/components/AppShell";
import {
  FrequencySelector,
  InlineDisclosureMenu,
  QuickCreateCard
} from "@/app/components/RegistryInterfaceKit";
import { MoneyInput } from "@/app/components/MoneyInput";
import {
  createBulkAssignments,
  copyPreviousMonthAssignments,
  createOneOffJob,
  createProject,
  createRoute,
  deleteAssignment,
  deleteAssignmentGroup,
  deleteOneOffJob,
  deleteProject,
  deleteRoute,
  updateAssignmentGroup,
  updateProject,
  updateOneOffJob,
  updateRoute
} from "@/app/actions";
import { prisma } from "@/lib/db";
import { serviceDirectionTitle } from "@/lib/labels";
import { MonthCalendarSelector } from "@/app/components/MonthCalendarSelector";
import { ServiceCalendarForm } from "@/app/components/ServiceCalendarForm";
import { LocalAccordion } from "@/app/components/LocalAccordion";
import { ActionForm } from "@/app/components/ActionForm";
import { PeriodFilter } from "@/app/components/PeriodFilter";
import { readSessionToken } from "@/lib/auth";
import { formatTRY } from "@/lib/format";
import { parsePeriod, periodDateWhere } from "@/lib/period";
import { assignmentAccessWhere, canEditOperations, isManager, isProjectOwner, isSubcontractor, projectAccessWhere, routeAccessWhere, vehicleAccessWhere } from "@/lib/permissions";
import { buildMonthlyTransferPlan } from "@/lib/monthly-transfer";

export const dynamic = "force-dynamic";

export default async function ProjectsPage({
  searchParams
}: {
  searchParams?: Promise<{ project?: string; route?: string; month?: string; range?: string }>;
}) {
  const params = await searchParams;
  const period = parsePeriod(params);
  const sessionCookie = (await cookies()).get("transitos_session")?.value;
  const user = sessionCookie ? await readSessionToken(sessionCookie).catch(() => null) : null;
  const canEdit = canEditOperations(user);
  const canManageStructure = isManager(user);
  const requestedProjectId = params?.project ?? null;
  const visibleAssignmentWhere = {
    AND: [{ serviceDate: periodDateWhere(period) }, assignmentAccessWhere(user)]
  };
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  const [projects, vehicles, oneOffRoutes, projectCompanies] = await Promise.all([
    prisma.project.findMany({
      where: projectAccessWhere(user),
      include: {
        projectCompany: { include: { ownerUsers: { select: { id: true, displayName: true } } } },
        routes: {
          where: routeAccessWhere(user),
          include: {
            assignments: {
              where: visibleAssignmentWhere,
              include: { vehicle: true },
              orderBy: [{ serviceDate: "asc" }, { serviceTime: "asc" }]
            }
          },
          orderBy: { name: "asc" }
        }
      },
      orderBy: { createdAt: "desc" }
    }),
    prisma.vehicle.findMany({ where: vehicleAccessWhere(user), orderBy: { fleetNumber: "asc" } }),
    prisma.serviceRoute.findMany({
      where: {
        AND: [
          { projectId: null },
          routeAccessWhere(user),
          { assignments: { some: visibleAssignmentWhere } }
        ]
      },
      include: {
        assignments: {
          where: visibleAssignmentWhere,
          include: { vehicle: true }
        }
      },
      orderBy: { createdAt: "desc" }
    }),
    canEdit ? prisma.projectCompany.findMany({
      include: { _count: { select: { projects: true } } },
      orderBy: { name: "asc" }
    }) : Promise.resolve([])
  ]);
  const initialProjectId = projects.some((project) => project.id === requestedProjectId)
    ? requestedProjectId
    : null;
  const initialRouteId = initialProjectId ? params?.route ?? null : null;
  const previousMonthEnd = new Date(period.startDate.getTime() - 1);
  const previousMonthStart = new Date(previousMonthEnd.getFullYear(), previousMonthEnd.getMonth(), 1, 0, 0, 0, 0);
  const routeIds = projects.flatMap((project) => project.routes.map((route) => route.id));
  const previousAssignments = canEdit && routeIds.length ? await prisma.serviceAssignment.findMany({
    where: {
      routeId: { in: routeIds },
      serviceDate: { gte: previousMonthStart, lte: previousMonthEnd }
    },
    include: { vehicle: true },
    orderBy: [{ serviceDate: "asc" }, { serviceTime: "asc" }]
  }) : [];
  const previousByRoute = new Map<string, typeof previousAssignments>();
  for (const assignment of previousAssignments) {
    const list = previousByRoute.get(assignment.routeId) ?? [];
    list.push(assignment);
    previousByRoute.set(assignment.routeId, list);
  }
  const currentMonthAssignments = projects.flatMap((project) => project.routes.flatMap((route) => route.assignments));

  return (
    <AppShell
      active="/transitos/projects"
      title={isSubcontractor(user) ? "Servis Projelerim" : isProjectOwner(user) ? "Projelerim" : "Projeler"}
      subtitle={isSubcontractor(user)
        ? "Yalnızca firmanızın araçlarıyla taşıdığı servisler ve güzergahlar gösterilir."
        : isProjectOwner(user)
          ? "Yalnızca sahibi olduğunuz projeler, güzergahlar ve servis planları gösterilir."
          : "Proje şirketi, güzergahlar, araç planları ve bağımsız tek seferlik işler."}
    >
      <PeriodFilter searchParams={params} hidden={{ project: initialProjectId, route: initialRouteId }} monthlyOnly />
      <div className="toolbar">
        {canManageStructure ? <QuickCreateCard title="Proje" body="Şirket, sahibi ve güzergah yapısını ekleyin.">
          <ModalAction label="Proje Ekle" title="Proje Ekle">
            <form className="stack" action={createProject}>
              <input type="hidden" name="_returnTo" value="/transitos/projects" />
              <ProjectFields projectCompanies={projectCompanies} />
              <div className="actions"><SubmitButton>✓ Proje Ekle</SubmitButton></div>
            </form>
          </ModalAction>
        </QuickCreateCard> : null}

        {canManageStructure ? <QuickCreateCard title="Tek seferlik iş" body="Projeye bağlamadan bağımsız servis oluşturun.">
          <ModalAction label="Tek Seferlik İş Ekle" title="Tek Seferlik İş Ekle">
            <form className="stack" action={createOneOffJob}>
              <input type="hidden" name="_returnTo" value="/transitos/projects" />
              <OneOffFields vehicles={vehicles} />
              <div className="actions"><SubmitButton>✓ Tek Seferlik İş Ekle</SubmitButton></div>
            </form>
          </ModalAction>
        </QuickCreateCard> : null}
      </div>
      <section className="stack project-accordion-stack section">
        {projects.map((project) => {
          const selected = initialProjectId === project.id;
          return <LocalAccordion
            className="project-accordion"
            id={`project-${project.id}`}
            key={project.id}
            defaultOpen={selected}
            group="projects"
            summaryClassName="project-accordion-summary"
            summary={<>
              <div className="project-accordion-copy">
                <div className="record-head">
                  <h2>{project.name}</h2>
                  <span className={statusClass(project.status)}>{statusTitle(project.status)}</span>
                </div>
                <p className="muted">{project.clientCompany}</p>
                <div className="inline-actions project-accordion-metrics">
                  <span className="badge gray">{project.personnelCount} personel</span>
                  <span className="badge blue">{project.routes.length} güzergah</span>
                </div>
              </div>
              <span className="project-accordion-toggle" aria-hidden="true">
                <span className="project-toggle-label project-toggle-label-closed">Detayları göster</span>
                <span className="project-toggle-label project-toggle-label-open">Detayları gizle</span>
                <ChevronDown size={20} />
              </span>
            </>}
          >
            <ProjectCard
              project={project}
              initialRouteId={initialProjectId === project.id ? initialRouteId : null}
              vehicles={vehicles}
              projectCompanies={projectCompanies}
              endOfToday={endOfToday}
              canEdit={canEdit}
              showMoney={canEdit}
              periodMonth={period.month}
              periodQuery={`month=${period.month}&range=${period.range}`}
              previousByRoute={previousByRoute}
              currentMonthAssignments={currentMonthAssignments}
            />
          </LocalAccordion>;
        })}
        {projects.length === 0 ? <section className="card muted">Başlamak için Proje Ekle penceresini kullanın.</section> : null}
      </section>

      <OneOffJobsPanel routes={oneOffRoutes} vehicles={vehicles} canEdit={canManageStructure} />
    </AppShell>
  );
}

function ProjectCard({ project, initialRouteId, vehicles, projectCompanies, endOfToday, canEdit, showMoney, periodMonth, periodQuery, previousByRoute, currentMonthAssignments }: { project: any; initialRouteId: string | null; vehicles: any[]; projectCompanies: any[]; endOfToday: Date; canEdit: boolean; showMoney: boolean; periodMonth: string; periodQuery: string; previousByRoute: Map<string, any[]>; currentMonthAssignments: any[] }) {
  const activeVehicles = new Set(project.routes.flatMap((route: any) => route.assignments.map((item: any) => item.vehicle.fleetNumber)));

  return (
    <section className="project-detail-panel" id={`project-detail-${project.id}`}>
      <div className="project-detail-intro">
        <h3>{project.projectCompany?.name ?? project.clientCompany}</h3>
        {canEdit ? <ModalAction
            label={<><Settings2 size={17} aria-hidden="true" /> Proje ayarları</>}
            ariaLabel={`${project.name} projesini düzenle`}
            buttonClassName="ghost compact-button project-settings-button"
            title={`${project.name} İşlemleri`}
          >
            <div className="stack">
              <form className="stack" action={updateProject}>
                <input type="hidden" name="id" value={project.id} />
                <input type="hidden" name="_returnTo" value={`/transitos/projects?project=${project.id}`} />
                <ProjectFields project={project} projectCompanies={projectCompanies} />
                <div className="actions"><SubmitButton>✓ Güncelle</SubmitButton></div>
              </form>
              <form className="actions" action={deleteProject}>
                <input type="hidden" name="id" value={project.id} />
                <input type="hidden" name="_returnTo" value="/transitos/projects" />
                <DeleteButton ariaLabel={`${project.name} projesini sil`}>
                  <Trash2 size={17} aria-hidden="true" />
                </DeleteButton>
              </form>
            </div>
          </ModalAction> : null}
      </div>

      <div className="grid section">
        <Metric title="Personel" value={project.personnelCount} />
        <Metric title="Güzergah" value={project.routes.length} />
        <Metric title="Bağlı Araç" value={activeVehicles.size} />
      </div>

      <div className="record-head section project-routes-heading">
        <div>
          <h3>Güzergâhlar</h3>
        </div>
        {canEdit ? <ModalAction label="Güzergah Ekle" title="Güzergah Ekle">
          <form className="stack" action={createRoute}>
            <input type="hidden" name="projectId" value={project.id} />
            <input type="hidden" name="_returnTo" value={`/transitos/projects?project=${project.id}`} />
            <RouteFields />
            <div className="actions"><SubmitButton>✓ Güzergah Ekle</SubmitButton></div>
          </form>
        </ModalAction> : null}
      </div>

      <div className="stack section">
        {project.routes.map((route: any) => (
          <RouteCard route={route} project={project} defaultOpen={initialRouteId === route.id} vehicles={vehicles} endOfToday={endOfToday} canEdit={canEdit} showMoney={showMoney} periodMonth={periodMonth} periodQuery={periodQuery} previousAssignments={previousByRoute.get(route.id) ?? []} currentMonthAssignments={currentMonthAssignments} key={route.id} />
        ))}
        {project.routes.length === 0 ? <p className="muted">Bu projeye henüz güzergah eklenmemiş.</p> : null}
      </div>

    </section>
  );
}

function RouteCard({ route, project, defaultOpen, vehicles, endOfToday, canEdit, showMoney, periodMonth, periodQuery, previousAssignments, currentMonthAssignments }: { route: any; project: any; defaultOpen: boolean; vehicles: any[]; endOfToday: Date; canEdit: boolean; showMoney: boolean; periodMonth: string; periodQuery: string; previousAssignments: any[]; currentMonthAssignments: any[] }) {
  const vehiclesText = Array.from(new Set(route.assignments.map((assignment: any) => assignment.vehicle.fleetNumber))).join(", ");
  const completedCount = route.assignments.filter((assignment: any) => assignment.serviceDate <= endOfToday).length;
  const returnTo = `/transitos/projects?project=${project.id}&route=${route.id}&${periodQuery}`;
  const occupiedDays = route.assignments.map((assignment: any) => ({
    date: dateInputValue(assignment.serviceDate)!,
    vehicleId: assignment.vehicle.id,
    vehicleName: `${assignment.vehicle.fleetNumber} · ${assignment.vehicle.plateNumber}`
  }));
  return (
    <details className="route-card route-accordion selectable-card" open={defaultOpen}>
      <summary className="route-card-link route-summary">
        <div>
          <h3 style={{ margin: 0 }}>{route.name}</h3>
          <p className="muted">{route.startPoint} → {route.endPoint}</p>
          <div className="chip-row">
            <span className="badge green"><CheckCircle2 size={14} aria-hidden="true" /> {completedCount} taşındı</span>
            <span className="badge yellow"><Clock3 size={14} aria-hidden="true" /> {route.assignments.length - completedCount} plan</span>
          </div>
          {vehiclesText ? <p className="muted">Bağlı araçlar: {vehiclesText}</p> : <p className="muted">Henüz araç bağlı değil.</p>}
        </div>
        <span className="route-summary-cue" aria-hidden="true"><ChevronDown size={18} /></span>
      </summary>
      <div className="record-head route-card-toolbar">
        <span className="badge gray">Servis planı</span>
        <div className="toolbar">
          {canEdit ? (
            <InlineDisclosureMenu label={<MoreHorizontal size={17} aria-hidden="true" />} tone="blue">
              <ModalAction
                label={<Pencil size={17} aria-hidden="true" />}
                ariaLabel={`${route.name} güzergahını düzenle`}
                buttonClassName="ghost icon-button"
                title={`${route.name} İşlemleri`}
              >
                <div className="stack">
                  <form className="stack" action={updateRoute}>
                    <input type="hidden" name="id" value={route.id} />
                    <input type="hidden" name="_returnTo" value={returnTo} />
                    <RouteFields route={route} />
                    <div className="actions"><SubmitButton>✓ Güzergahı Güncelle</SubmitButton></div>
                  </form>
                  <form className="actions" action={deleteRoute}>
                    <input type="hidden" name="id" value={route.id} />
                    <input type="hidden" name="_returnTo" value={`/transitos/projects?project=${project.id}`} />
                    <DeleteButton ariaLabel={`${route.name} güzergahını sil`}>
                      <Trash2 size={17} aria-hidden="true" />
                    </DeleteButton>
                  </form>
                </div>
              </ModalAction>
            </InlineDisclosureMenu>
          ) : null}
        </div>
      </div>

      <div className="route-expand-body">
        <ServiceLedger assignments={route.assignments} projectId={project.id} routeId={route.id} returnTo={returnTo} vehicles={vehicles} endOfToday={endOfToday} canEdit={canEdit} showMoney={showMoney} />

        {canEdit ? (
          <div className="route-planning-actions">
          <PreviousMonthTransfer
            route={route}
            projectId={project.id}
            targetMonth={periodMonth}
            returnTo={returnTo}
            sourceAssignments={previousAssignments}
            currentAssignments={currentMonthAssignments}
          />
          <ModalAction
            buttonClassName="service-planner-trigger"
            title={`${route.name} · Yeni Servis Planı`}
            label={<>
              <span className="service-planner-disclosure-icon" aria-hidden="true"><Plus size={20} /></span>
              <span>
                <strong>Servis Ekle</strong>
                <small>Takvimden gün, araç, saat ve servis ücretini planlayın.</small>
              </span>
            </>}
          >
            <section className="service-planner service-create-modal-content section">
              <div>
                <h3>Takvim ve ücretlendirme</h3>
              </div>
              <ServiceCalendarForm className="stack service-form fixed-calendar-form" action={createBulkAssignments} occupiedDays={occupiedDays}>
                <input type="hidden" name="projectId" value={project.id} />
                <input type="hidden" name="routeId" value={route.id} />
                <input type="hidden" name="_returnTo" value={returnTo} />
                <BulkAssignmentFields vehicles={vehicles} defaultMonth={periodMonth} occupiedDays={occupiedDays} />
                <div className="actions"><SubmitButton>✓ Seçili Günleri Planla</SubmitButton></div>
              </ServiceCalendarForm>
            </section>
          </ModalAction>
          </div>
        ) : null}
      </div>
    </details>
  );
}

function PreviousMonthTransfer({ route, projectId, targetMonth, returnTo, sourceAssignments, currentAssignments }: { route: any; projectId: string; targetMonth: string; returnTo: string; sourceAssignments: any[]; currentAssignments: any[] }) {
  const [targetYear, targetMonthNumber] = targetMonth.split("-").map(Number);
  const sameDayCounts = new Map<number, number>();
  for (const assignment of sourceAssignments) {
    const day = assignment.serviceDate.getDate();
    sameDayCounts.set(day, (sameDayCounts.get(day) ?? 0) + 1);
  }
  const currentByTime = new Map<string, any[]>();
  for (const assignment of currentAssignments) {
    const key = `${dateInputValue(assignment.serviceDate)}|${timeInputValue(assignment.serviceTime)}`;
    const list = currentByTime.get(key) ?? [];
    list.push(assignment);
    currentByTime.set(key, list);
  }

  const transferPlan=buildMonthlyTransferPlan(sourceAssignments,targetYear,targetMonthNumber-1);
  const plannedSlotCounts=new Map<string,number>();
  for(const candidate of transferPlan){const key=`${dateInputValue(candidate.targetDate)}|${timeInputValue(candidate.assignment.serviceTime)}`;plannedSlotCounts.set(key,(plannedSlotCounts.get(key)||0)+1);}
  const rows = transferPlan.map(({assignment,targetDate,repeated,selectionKey}) => {
    const day = assignment.serviceDate.getDate();
    const sameTime = currentByTime.get(`${dateInputValue(targetDate)}|${timeInputValue(assignment.serviceTime)}`) ?? [];
    return {
      assignment,
      day,
      targetDate,
      repeated,
      selectionKey,
      exactDuplicate: sameTime.some((candidate) => candidate.routeId === route.id && candidate.vehicleId === assignment.vehicleId && candidate.direction === assignment.direction),
      vehicleConflict: sameTime.some((candidate) => candidate.vehicleId === assignment.vehicleId),
      routeSlotConflict: sameTime.some((candidate) => candidate.routeId === route.id) || (plannedSlotCounts.get(`${dateInputValue(targetDate)}|${timeInputValue(assignment.serviceTime)}`)||0)>1
    };
  });
  const selectableCount = rows.filter((row) => row.targetDate && !row.exactDuplicate && !row.vehicleConflict).length;
  const blockedCount = rows.length - selectableCount;
  const previousMonthTitle = sourceAssignments[0]?.serviceDate.toLocaleDateString("tr-TR", { month: "long", year: "numeric" }) ?? "Önceki ay";
  const targetMonthTitle = new Date(targetYear, targetMonthNumber - 1, 1).toLocaleDateString("tr-TR", { month: "long", year: "numeric" });

  return (
    <ModalAction
      buttonClassName="ghost previous-month-trigger"
      title={`${route.name} · Önceki Aydan Aktar`}
      label={<><Copy size={18} aria-hidden="true" /><span>Önceki aydan aktar</span></>}
    >
      <ActionForm
        className="stack transfer-preview"
        action={copyPreviousMonthAssignments}
        requiredSelectionName="sourceAssignmentIds"
        requiredSelectionMessage="Aktarmak için en az bir servis seçin."
      >
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="routeId" value={route.id} />
        <input type="hidden" name="targetMonth" value={targetMonth} />
        <input type="hidden" name="_returnTo" value={returnTo} />

        <div className="transfer-summary" role="status">
          <ShieldCheck size={22} aria-hidden="true" />
          <div>
            <strong>{previousMonthTitle} → {targetMonthTitle}</strong>
            <p>Haftanın günü ve ay içindeki sırası korunur. Hedef ayın ek haftası, önceki ayın aynı gündeki son servisleriyle tamamlanır; bu kayıtlar ayrıca işaretlidir. {selectableCount} kayıt aktarılabilir{blockedCount ? `, ${blockedCount} kayıt güvenlik nedeniyle kapalı` : ""}.</p>
          </div>
        </div>

        {rows.length ? (
          <fieldset className="transfer-list">
            <legend>Aktarılacak servisleri seçin</legend>
            {rows.map((row) => {
              const blocked = !row.targetDate || row.exactDuplicate || row.vehicleConflict;
              const repeatedDay = (sameDayCounts.get(row.day) ?? 0) > 1;
              return (
                <label className={`transfer-row ${blocked ? "is-blocked" : row.routeSlotConflict ? "has-warning" : ""}`} key={row.selectionKey}>
                  <input
                    type="checkbox"
                    name="sourceAssignmentIds"
                    value={row.selectionKey}
                    defaultChecked={!blocked && !row.routeSlotConflict}
                    disabled={blocked}
                  />
                  <span className="transfer-row-main">
                    <strong>{row.targetDate ? row.targetDate.toLocaleDateString("tr-TR", { day: "numeric", month: "short", weekday: "short" }) : `${row.day}. gün`}</strong>
                    <span>{formatServiceTime(row.assignment.serviceTime)} · {row.assignment.vehicle.fleetNumber} · {serviceDirectionTitle(row.assignment.direction)}</span>
                  </span>
                  <span className="transfer-row-status">
                    {row.repeated ? <span className="badge blue">Ek hafta · son haftadan tekrar</span> : null}
                    {!row.targetDate ? <span className="badge gray">Bu ayda gün yok</span> : null}
                    {row.exactDuplicate ? <span className="badge gray">Zaten mevcut</span> : null}
                    {!row.exactDuplicate && row.vehicleConflict ? <span className="badge red"><AlertTriangle size={13} /> Araç çakışıyor</span> : null}
                    {!blocked && row.routeSlotConflict ? <span className="badge yellow"><AlertTriangle size={13} /> Aynı saat dolu</span> : null}
                    {!blocked && !row.routeSlotConflict && repeatedDay ? <span className="badge blue">Aynı gün birden fazla servis</span> : null}
                    {!blocked && !row.routeSlotConflict && !repeatedDay ? <span className="badge green">Aktarılabilir</span> : null}
                  </span>
                </label>
              );
            })}
          </fieldset>
        ) : (
          <div className="transfer-empty">Önceki ay bu güzergâhta aktarılabilecek servis bulunmuyor.</div>
        )}

        {rows.some((row) => row.routeSlotConflict && !row.exactDuplicate && !row.vehicleConflict) ? (
          <Field label="Aynı saat doluysa" hint="Farklı araçla aynı güzergâh ve saatte servis bulunursa uygulanacak kural.">
            <select name="conflictPolicy" defaultValue="safe-only">
              <option value="safe-only">Çakışanları atla (önerilen)</option>
              <option value="include-route-slots">Seçtiklerimi yine de aktar</option>
            </select>
          </Field>
        ) : <input type="hidden" name="conflictPolicy" value="safe-only" />}

        <div className="transfer-rules" aria-label="Aktarım güvenlik kuralları">
          <strong>Koruma kuralları</strong>
          <ul>
            <li>Kesin kopyalar tekrar oluşturulmaz.</li>
            <li>Aynı araç aynı saatte iki güzergâha atanmaz.</li>
            <li>Farklı araçların aynı gün yaptığı servisler ayrı ayrı korunur.</li>
          </ul>
        </div>
        <div className="actions"><SubmitButton disabled={selectableCount === 0}>Seçili servisleri aktar</SubmitButton></div>
      </ActionForm>
    </ModalAction>
  );
}

function ServiceLedger({ assignments, projectId, routeId, returnTo, vehicles, endOfToday, canEdit, showMoney }: { assignments: any[]; projectId: string; routeId: string; returnTo: string; vehicles: any[]; endOfToday: Date; canEdit: boolean; showMoney: boolean }) {
  if (!assignments.length) {
    return <section className="service-ledger empty section"><p className="muted">Bu güzergaha henüz servis eklenmemiş.</p></section>;
  }

  const groups = groupServiceAssignments(assignments, endOfToday);

  return (
    <section className="service-ledger service-summary-list section" aria-label="Güzergah servis özeti">
      <div className="service-summary-head">
        <div>
          <strong>Takvim ve servis özeti</strong>
          <p className="muted">Aynı araç, saat, servis türü ve ücretler tek satırda gruplanır.</p>
        </div>
        <span className="badge gray">{assignments.length} kayıt · {groups.length} özet</span>
      </div>

      {groups.map((group) => {
        const title = serviceDirectionTitle(group.direction);
        return (
          <article className={`service-summary-row ${directionRowClass(group.direction)}`} key={group.key}>
            <div className="service-summary-main">
              <div className="service-summary-title">
                <strong>{group.vehicle.fleetNumber}</strong>
                <span className={directionBadgeClass(group.direction)}>{title}</span>
                {group.completedServices > 0 ? <span className="badge green">✓ Taşındı</span> : <span className="badge yellow">◷ Planlandı</span>}
              </div>
              <p className="muted">
                {group.selectedDays} seçili gün · {group.completedDays} tamamlanan gün · {group.pendingDays} bekleyen gün · {formatServiceTime(group.serviceTime)}
              </p>
              {showMoney ? (
                <p className="muted service-summary-line">
                  {group.completedServices} tamamlanan servis · servis başı {formatTRY(group.carrierUnitPrice)} · hakediş {formatTRY(group.carrierCompleted)} / kalan {formatTRY(group.carrierPending)} / toplam {formatTRY(group.carrierTotal)}
                </p>
              ) : (
                <p className="muted service-summary-line">
                  {group.totalServices} toplam servis · {group.completedServices} taşındı · {group.pendingServices} planlandı
                </p>
              )}
            </div>
            {showMoney ? (
              <div className="service-summary-money">
                <span className="money-completed"><small>Taşınan</small><strong>{formatTRY(group.carrierCompleted)}</strong></span>
                <span className="money-pending"><small>Kalan</small><strong>{formatTRY(group.carrierPending)}</strong></span>
                <span className="money-total"><small>Toplam</small><strong>{formatTRY(group.carrierTotal)}</strong></span>
              </div>
            ) : null}
            {canEdit ? (
              <div className="service-summary-actions">
                <ModalAction
                  label={<MoreHorizontal size={17} aria-hidden="true" />}
                  ariaLabel={`${group.vehicle.fleetNumber} ${title} servislerini düzenle`}
                  title={`${group.vehicle.fleetNumber} ${title} Servisleri`}
                  buttonClassName="ghost icon-button service-summary-menu"
                >
                  <ServiceGroupDetails group={group} projectId={projectId} routeId={routeId} returnTo={returnTo} vehicles={vehicles} endOfToday={endOfToday} showMoney={showMoney} />
                </ModalAction>
              </div>
            ) : null}
          </article>
        );
      })}
    </section>
  );
}

function ServiceGroupDetails({
  group,
  projectId,
  routeId,
  returnTo,
  vehicles,
  endOfToday,
  showMoney
}: {
  group: ServiceAssignmentGroup;
  projectId: string;
  routeId: string;
  returnTo: string;
  vehicles: { id: string; fleetNumber: string; plateNumber: string }[];
  endOfToday: Date;
  showMoney: boolean;
}) {
  const selectedDates = Array.from(new Set(group.assignments.map((assignment) => dateInputValue(assignment.serviceDate)).filter(Boolean) as string[])).sort();
  const firstAssignment = group.assignments[0];

  return (
    <div className="service-summary-detail">
      <div className="service-summary-detail-overview">
        <div>
          <span className={directionBadgeClass(group.direction)}>{serviceDirectionTitle(group.direction)}</span>
          <strong>{group.vehicle.fleetNumber} · {group.vehicle.plateNumber}</strong>
          <p className="muted">{group.selectedDays} gün · {group.completedDays} tamamlanan gün · {group.pendingDays} bekleyen gün · {formatServiceTime(group.serviceTime)}</p>
        </div>
        {showMoney ? (
          <div className="service-summary-detail-totals">
            <span className="money-completed"><small>Tamamlanan</small><strong>{formatTRY(group.carrierCompleted)}</strong></span>
            <span className="money-pending"><small>Kalan</small><strong>{formatTRY(group.carrierPending)}</strong></span>
            <span className="money-total"><small>Toplam</small><strong>{formatTRY(group.carrierTotal)}</strong></span>
          </div>
        ) : null}
      </div>

      <ActionForm
        className="stack service-form service-group-edit-form"
        action={updateAssignmentGroup}
        dirtyGuard
        requiredSelectionName="serviceDates"
        requiredSelectionMessage="Servis grubunda en az bir gün seçili olmalıdır. Grubu tamamen kaldırmak için silme işlemini kullanın."
      >
        {group.assignments.map((assignment) => <input key={assignment.id} type="hidden" name="assignmentIds" value={assignment.id} />)}
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="routeId" value={routeId} />
        <input type="hidden" name="_returnTo" value={returnTo} />
        <div className="service-group-edit-head">
          <div>
            <strong>Toplu servis düzenleme</strong>
            <p className="muted">Bu gruptaki gün, saat, araç, servis türü ve ücretleri birlikte güncellenir.</p>
          </div>
          <span className="badge blue">{selectedDates.length} gün</span>
        </div>
        <BulkGroupEditFields group={group} vehicles={vehicles} selectedDates={selectedDates} />
        <div className="service-group-edit-actions">
          <SubmitButton>✓ Toplu Güncelle</SubmitButton>
        </div>
      </ActionForm>

      <form className="service-group-danger" action={deleteAssignmentGroup} data-confirm-danger="true">
        {group.assignments.map((assignment) => <input key={assignment.id} type="hidden" name="assignmentIds" value={assignment.id} />)}
        <input type="hidden" name="_returnTo" value={returnTo} />
        <DeleteButton ariaLabel="Bu servis grubunu sil">
          <Trash2 size={17} aria-hidden="true" />
          <span>Servis grubunu sil</span>
        </DeleteButton>
      </form>

      <div className="service-summary-detail-list">
        <div className="service-summary-detail-list-head">
          <strong>Tekil günler</strong>
          <span className="muted">Gerekirse yalnızca belirli bir günü silebilirsiniz.</span>
        </div>
        {group.assignments.map((assignment) => {
          const completed = assignment.serviceDate <= endOfToday;
          const carrierTotal = Number(assignment.pricePerService) * assignment.serviceCount;
          const clientTotal = Number(assignment.clientPricePerService) * assignment.serviceCount;
          return (
            <details className="service-summary-detail-card" key={assignment.id}>
              <summary>
                <span>
                  <strong>{assignment.serviceDate.toLocaleDateString("tr-TR")} · {formatServiceTime(assignment.serviceTime)}</strong>
                  <small>{assignment.serviceCount} servis · {assignment.vehicle.fleetNumber}</small>
                </span>
                <span className={completed ? "badge green" : "badge yellow"}>{completed ? "✓ Taşındı" : "◷ Planlandı"}</span>
                {showMoney ? <b>{formatTRY(carrierTotal)}</b> : null}
              </summary>
              {showMoney ? (
                <div className="service-summary-detail-money">
                  <span>Taşıyıcı: {formatTRY(carrierTotal)} · {formatTRY(Number(assignment.pricePerService))} / servis</span>
                  <span>Proje: {formatTRY(clientTotal)} · {formatTRY(Number(assignment.clientPricePerService))} / servis</span>
                </div>
              ) : null}
              <form className="service-summary-delete" action={deleteAssignment} data-confirm-danger="true">
                <input type="hidden" name="id" value={assignment.id} />
                <input type="hidden" name="_returnTo" value={returnTo} />
                <DeleteButton ariaLabel="Bu servisi sil">
                  <Trash2 size={17} aria-hidden="true" />
                </DeleteButton>
              </form>
            </details>
          );
        })}
        {!firstAssignment ? <p className="muted">Bu grupta servis kaydı bulunmuyor.</p> : null}
      </div>
    </div>
  );
}

function ProjectFields({ project, projectCompanies }: { project?: any; projectCompanies: { id: string; name: string }[] }) {
  return (
    <>
      <FormSection title="Proje bilgileri" description="Önce projeyi tanımlayan temel bilgileri girin.">
        <Field label="Proje adı" hint="İç takipte görünen ad."><input name="name" defaultValue={project?.name ?? ""} required /></Field>
        <Field label="Proje şirketi" hint="Projenin sahibi olan şirket. Aynı şirket birden fazla projede seçilebilir.">
          <select name="projectCompanyId" defaultValue={project?.projectCompanyId ?? ""} required>
            <option value="">Şirket seçin</option>
            {projectCompanies.map((company) => <option value={company.id} key={company.id}>{company.name}</option>)}
          </select>
        </Field>
        <Field label="Personel" hint="Taşınacak toplam personel."><input name="personnelCount" type="number" defaultValue={project?.personnelCount ?? 0} /></Field>
        <Field label="Durum" hint="Planlama, aktif veya tamamlandı.">
          <select name="status" defaultValue={project?.status ?? "PLANNING"}>
            <option value="PLANNING">Planlama</option><option value="ACTIVE">Aktif</option><option value="COMPLETED">Tamamlandı</option><option value="PASSIVE">Pasif</option>
          </select>
        </Field>
      </FormSection>
    </>
  );
}

function RouteFields({ route }: { route?: any }) {
  return (
    <FormSection title="Güzergah bilgileri" description="Servisin nereden başlayıp nerede biteceğini tanımlayın.">
      <Field label="Güzergah adı" hint="Kartlarda ve raporlarda görünen ad."><input name="name" defaultValue={route?.name ?? ""} required /></Field>
      <Field label="Başlangıç" hint="Çıkış noktası."><input name="startPoint" defaultValue={route?.startPoint ?? ""} required /></Field>
      <Field label="Bitiş" hint="Varış noktası."><input name="endPoint" defaultValue={route?.endPoint ?? ""} required /></Field>
      <Field label="Proje sahibi servis ücreti" hint="Bu güzergâhta proje sahibine kesilecek servis başı TL tutarı. Yeni planlanan servislere otomatik uygulanır.">
        <MoneyInput name="defaultClientPricePerService" label="₺ Proje sahibi servis başı" defaultValue={Number(route?.defaultClientPricePerService ?? 0)} />
      </Field>
    </FormSection>
  );
}

function AssignmentOptions({ vehicles }: { vehicles: { id: string; fleetNumber: string; plateNumber: string }[] }) {
  return (
    <FormSection title="Servis ayrıntıları" description="Araç, servis türü ve ücret bilgilerini tamamlayın.">
      <Field label="Araç" hint="Bu servise gidecek araç.">
        <select name="vehicleId" required>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.fleetNumber} · {vehicle.plateNumber}</option>)}</select>
      </Field>
      <Field label="İş türü" hint="Proje güzergahları için sabah, akşam, gece veya mesai seçilir. Tek seferlik işler ayrı panelden eklenir.">
        <ServiceDirectionSelector />
      </Field>
      <Field label="Taşıyıcı hakedişi" hint="Bu servisin taşeron servis başı TL tutarı."><MoneyInput name="pricePerService" label="₺ Taşıyıcı servis başı" /></Field>
    </FormSection>
  );
}

function BulkAssignmentFields({ vehicles, defaultMonth, occupiedDays = [] }: { vehicles: { id: string; fleetNumber: string; plateNumber: string }[]; defaultMonth: string; occupiedDays?: { date: string; vehicleName: string }[] }) {
  return (
    <>
      <div className="service-create-layout">
        <div className="service-create-calendar-panel">
          <Field label="Servis günleri" hint="Seçilen her gün için bir servis kaydı oluşturulur.">
            <MonthCalendarSelector name="serviceDates" mode="multiple" defaultMonth={defaultMonth} occupiedDays={occupiedDays} />
          </Field>
        </div>
        <aside className="service-create-settings-panel" aria-label="Yeni servis ayarları">
          <div className="service-group-settings-copy">
            <strong>Servis ayarları</strong>
            <small>Seçtiğiniz günlerin tamamına uygulanır.</small>
          </div>
          <Field label="Saat" hint="Oluşturulacak servislerin saati."><input name="serviceTime" type="time" defaultValue="07:30" required /></Field>
          <AssignmentOptions vehicles={vehicles} />
        </aside>
      </div>
    </>
  );
}

function BulkGroupEditFields({
  group,
  vehicles,
  selectedDates
}: {
  group: ServiceAssignmentGroup;
  vehicles: { id: string; fleetNumber: string; plateNumber: string }[];
  selectedDates: string[];
}) {
  return (
    <div className="service-group-editor-layout">
      <div className="service-group-calendar-panel">
        <Field label="Çalışma takvimi" hint="Gün eklemek veya kaldırmak için takvimden seçim yapın.">
          <MonthCalendarSelector
            name="serviceDates"
            mode="multiple"
            defaultMonth={dateInputValue(group.firstDate)?.slice(0, 7)}
            defaultDates={selectedDates}
          />
        </Field>
      </div>
      <aside className="service-group-settings-panel" aria-label="Servis ayarları">
        <div className="service-group-settings-copy">
          <strong>Servis ayarları</strong>
          <small>Seçili günlerin tamamına uygulanır.</small>
        </div>
        <div className="service-group-edit-grid">
        <Field label="Servis saati" hint="Seçili tüm günlerde kullanılacak saat.">
          <input name="serviceTime" type="time" defaultValue={timeInputValue(group.serviceTime) ?? "07:30"} required />
        </Field>
        <Field label="Araç" hint="Bu gruptaki servislerin tamamına atanacak araç.">
          <select name="vehicleId" defaultValue={group.vehicle?.id} required>
            {vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.fleetNumber} · {vehicle.plateNumber}</option>)}
          </select>
        </Field>
        <Field label="İş türü" hint="Sabah, akşam, gece veya mesai ayrımı.">
          <ServiceDirectionSelector defaultValue={group.direction} />
        </Field>
        <Field label="Taşıyıcı hakedişi" hint="Taşerona servis başına yazılacak TL tutarı.">
          <MoneyInput name="pricePerService" label="₺ Taşıyıcı servis başı" defaultValue={group.carrierUnitPrice} />
        </Field>
        </div>
      </aside>
      </div>
  );
}

function OneOffFields({
  vehicles,
  route,
  assignment
}: {
  vehicles: { id: string; fleetNumber: string; plateNumber: string }[];
  route?: any;
  assignment?: any;
}) {
  return (
    <>
      <Field label="İş adı" hint="Tek seferlik iş kartında görünecek ad."><input name="name" defaultValue={route?.name ?? "Tek seferlik iş"} required /></Field>
      <Field label="Başlangıç" hint="Çıkış noktası."><input name="startPoint" defaultValue={route?.startPoint ?? ""} required /></Field>
      <Field label="Bitiş" hint="Varış noktası."><input name="endPoint" defaultValue={route?.endPoint ?? ""} required /></Field>
      <Field label="Gün" hint="İşin yapılacağı tarih."><input name="serviceDate" type="date" defaultValue={dateInputValue(assignment?.serviceDate)} required /></Field>
      <Field label="Saat" hint="Servis başlangıç saati."><input name="serviceTime" type="time" defaultValue={timeInputValue(assignment?.serviceTime) ?? "07:30"} required /></Field>
      <Field label="Araç" hint="Bu işe yönlendirilecek araç.">
        <select name="vehicleId" defaultValue={assignment?.vehicleId} required>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.fleetNumber} · {vehicle.plateNumber}</option>)}</select>
      </Field>
      <div className="form-section-title">
        <strong>Tek Seferlik İş Ücretleri</strong>
        <small>Bu iş kendi güzergah kartı gibi saklanır; servis kaydı bu fiyatları kullanır.</small>
      </div>
      <Field label="Taşıyıcı hakediş fiyatı" hint="Servis başına TL."><MoneyInput name="pricePerService" label="₺ Taşıyıcı servis başı" defaultValue={assignment ? Number(assignment.pricePerService) : 0} /></Field>
      <Field label="Proje sahibi fatura fiyatı" hint="Müşteriye servis başı TL."><MoneyInput name="clientPricePerService" label="₺ Proje servis başı" defaultValue={assignment ? Number(assignment.clientPricePerService ?? 0) : 0} /></Field>
    </>
  );
}

function OneOffJobsPanel({ routes, vehicles, canEdit }: { routes: any[]; vehicles: { id: string; fleetNumber: string; plateNumber: string }[]; canEdit: boolean }) {
  const visibleRoutes = routes.filter((route) => route.assignments.length > 0);

  return (
    <section className="card section">
      <div className="record-head">
        <div>
          <h2 style={{ marginTop: 0 }}>Tek Seferlik İşler</h2>
          <p className="muted">Projeye bağlı olmayan bağımsız işler burada görüntülenir.</p>
        </div>
        <span className="badge gray">{visibleRoutes.length} iş</span>
      </div>

      {visibleRoutes.length === 0 ? (
        <p className="muted">Seçili ayda tek seferlik iş bulunmuyor.</p>
      ) : (
        <div className="grid section">
          {visibleRoutes.map((route) => {
            const assignment = route.assignments[0];
            return (
              <article className="card one-off-row" key={route.id}>
                <div className="record-head">
                  <div>
                    <h3 style={{ margin: 0 }}>{route.name}</h3>
                    <p className="muted">{route.startPoint} → {route.endPoint}</p>
                  </div>
                  {canEdit ? <ModalAction
                    label={<MoreHorizontal size={17} aria-hidden="true" />}
                    ariaLabel={`${route.name} tek seferlik iş işlemleri`}
                    buttonClassName="ghost icon-button"
                    title={`${route.name} İşlemleri`}
                  >
                    <div className="stack">
                      <form className="stack" action={updateOneOffJob}>
                        <input type="hidden" name="routeId" value={route.id} />
                        <input type="hidden" name="assignmentId" value={assignment?.id ?? ""} />
                        <input type="hidden" name="_returnTo" value="/transitos/projects" />
                        <OneOffFields vehicles={vehicles} route={route} assignment={assignment} />
                        <div className="actions"><SubmitButton>✓ Güncelle</SubmitButton></div>
                      </form>
                      <form className="stack" action={deleteOneOffJob}>
                        <input type="hidden" name="routeId" value={route.id} />
                        <input type="hidden" name="_returnTo" value="/transitos/projects" />
                        <p>Bu tek seferlik iş silinecek.</p>
                        <div className="actions">
                          <DeleteButton ariaLabel={`${route.name} tek seferlik işi sil`}>
                            <Trash2 size={17} aria-hidden="true" />
                          </DeleteButton>
                        </div>
                      </form>
                    </div>
                  </ModalAction> : null}
                </div>
                {assignment ? (
                  <p className="muted">
                    {assignment.serviceDate.toLocaleDateString("tr-TR")} · {assignment.serviceTime.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })} · {assignment.vehicle.fleetNumber}
                  </p>
                ) : (
                  <p className="muted">Araç/servis kaydı yok.</p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function dateInputValue(date?: Date) {
  if (!date) return undefined;
  return date.toISOString().slice(0, 10);
}

function ServiceDirectionSelector({ defaultValue = "MORNING" }: { defaultValue?: string }) {
  return (
    <FrequencySelector
      name="direction"
      label="Servis türü"
      defaultValue={defaultValue}
      options={[
        { value: "MORNING", label: "Sabah", tone: "green" },
        { value: "EVENING", label: "Akşam", tone: "blue" },
        { value: "NIGHT", label: "Gece", tone: "gray" },
        { value: "OVERTIME", label: "Mesai", tone: "red" }
      ]}
    />
  );
}

function timeInputValue(date?: Date) {
  if (!date) return undefined;
  return date.toISOString().slice(11, 16);
}

type ServiceAssignmentGroup = {
  key: string;
  direction: string;
  serviceTime: Date;
  vehicle: any;
  assignments: any[];
  serviceCount: number;
  selectedDays: number;
  completedDays: number;
  pendingDays: number;
  completedServices: number;
  pendingServices: number;
  totalServices: number;
  carrierUnitPrice: number;
  clientUnitPrice: number;
  carrierCompleted: number;
  carrierPending: number;
  carrierTotal: number;
  clientCompleted: number;
  clientPending: number;
  clientTotal: number;
  firstDate: Date;
};

function groupServiceAssignments(assignments: any[], endOfToday: Date): ServiceAssignmentGroup[] {
  const groups = new Map<string, ServiceAssignmentGroup>();
  const sortedAssignments = [...assignments].sort((first, second) => {
    const dateDiff = first.serviceDate.getTime() - second.serviceDate.getTime();
    if (dateDiff !== 0) return dateDiff;
    return first.serviceTime.getTime() - second.serviceTime.getTime();
  });

  sortedAssignments.forEach((assignment) => {
    const carrierUnitPrice = Number(assignment.pricePerService ?? 0);
    const clientUnitPrice = Number(assignment.clientPricePerService ?? 0);
    const serviceCount = Number(assignment.serviceCount ?? 1);
    const legacyKey = [
      assignment.vehicleId,
      assignment.direction,
      timeInputValue(assignment.serviceTime) ?? "",
      serviceCount,
      carrierUnitPrice,
      clientUnitPrice
    ].join("|");
    const key = assignment.seriesId ? `series:${assignment.seriesId}` : `legacy:${legacyKey}`;
    const completed = assignment.serviceDate <= endOfToday;
    const carrierValue = carrierUnitPrice * serviceCount;
    const clientValue = clientUnitPrice * serviceCount;
    const existing = groups.get(key);

    if (!existing) {
      groups.set(key, {
        key,
        direction: assignment.direction,
        serviceTime: assignment.serviceTime,
        vehicle: assignment.vehicle,
        assignments: [assignment],
        serviceCount,
        selectedDays: 0,
        completedDays: 0,
        pendingDays: 0,
        completedServices: completed ? serviceCount : 0,
        pendingServices: completed ? 0 : serviceCount,
        totalServices: serviceCount,
        carrierUnitPrice,
        clientUnitPrice,
        carrierCompleted: completed ? carrierValue : 0,
        carrierPending: completed ? 0 : carrierValue,
        carrierTotal: carrierValue,
        clientCompleted: completed ? clientValue : 0,
        clientPending: completed ? 0 : clientValue,
        clientTotal: clientValue,
        firstDate: assignment.serviceDate
      });
      return;
    }

    existing.assignments.push(assignment);
    existing.completedServices += completed ? serviceCount : 0;
    existing.pendingServices += completed ? 0 : serviceCount;
    existing.totalServices += serviceCount;
    existing.carrierCompleted += completed ? carrierValue : 0;
    existing.carrierPending += completed ? 0 : carrierValue;
    existing.carrierTotal += carrierValue;
    existing.clientCompleted += completed ? clientValue : 0;
    existing.clientPending += completed ? 0 : clientValue;
    existing.clientTotal += clientValue;
  });

  return Array.from(groups.values())
    .map((group) => {
      const selectedDates = new Set(group.assignments.map((assignment) => dateInputValue(assignment.serviceDate)));
      const completedDates = new Set(group.assignments.filter((assignment) => assignment.serviceDate <= endOfToday).map((assignment) => dateInputValue(assignment.serviceDate)));
      const pendingDates = new Set(group.assignments.filter((assignment) => assignment.serviceDate > endOfToday).map((assignment) => dateInputValue(assignment.serviceDate)));
      return {
        ...group,
        selectedDays: selectedDates.size,
        completedDays: completedDates.size,
        pendingDays: pendingDates.size
      };
    })
    .sort((first, second) => {
      const dateDiff = first.firstDate.getTime() - second.firstDate.getTime();
      if (dateDiff !== 0) return dateDiff;
      const timeDiff = first.serviceTime.getTime() - second.serviceTime.getTime();
      if (timeDiff !== 0) return timeDiff;
      return `${first.vehicle.fleetNumber}`.localeCompare(`${second.vehicle.fleetNumber}`, "tr");
    });
}

function formatServiceTime(date?: Date) {
  if (!date) return "--:--";
  return date.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
}

function Metric({ title, value }: { title: string; value: string | number }) {
  return (
    <article className="card metric">
      <span className="muted">{title}</span>
      <strong>{value}</strong>
    </article>
  );
}

function statusClass(value: string) {
  if (value === "ACTIVE") return "badge green";
  if (value === "PASSIVE") return "badge gray";
  if (value === "COMPLETED") return "badge gray";
  if (value === "MAINTENANCE") return "badge red";
  return "badge yellow";
}

function statusTitle(value: string) {
  if (value === "ACTIVE") return "Aktif";
  if (value === "PASSIVE") return "Pasif";
  if (value === "COMPLETED") return "Tamamlandı";
  if (value === "MAINTENANCE") return "Bakımda";
  return "Planlama";
}

function directionRowClass(value: string) {
  if (value === "OVERTIME") return "extra-row";
  if (value === "ONE_OFF") return "one-off-row";
  if (value === "NIGHT") return "night-row";
  return "";
}

function directionBadgeClass(value: string) {
  if (value === "OVERTIME") return "badge red";
  if (value === "ONE_OFF") return "badge gray";
  if (value === "NIGHT") return "badge blue";
  return "badge green";
}
