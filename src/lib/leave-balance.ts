import { doc, runTransaction, type Firestore } from 'firebase/firestore';
import { eachDayOfInterval, format, getDay } from 'date-fns';
import { getScheduleForDate } from '@/lib/calculations';

export interface LeaveBalanceFields {
    ferieBalance?: number;
    ferieMonthlyAccrual?: number;
    lastFerieAccrualMonth?: string;
    permessiBalance?: number;
    permessiMonthlyAccrual?: number;
    lastPermessiAccrualMonth?: string;
    rolBalance?: number;
    bancaOreBalance?: number;
    leaveBalanceSource?: string;
    leaveBalancePeriod?: string;
    leaveBalanceYM?: string;
    leaveBalanceSyncedAt?: number;
}

export function roundLeaveValue(val: number): number {
    return Math.round((Number(val) || 0) * 100) / 100;
}

export function getCurrentYearMonth(date: Date = new Date()): string {
    return format(date, 'yyyy-MM');
}

export function monthsBetweenYM(fromYM: string, toYM: string): number {
    const [y1, m1] = fromYM.split('-').map(Number);
    const [y2, m2] = toYM.split('-').map(Number);
    if (!y1 || !m1 || !y2 || !m2) return 0;
    return (y2 - y1) * 12 + (m2 - m1);
}

/**
 * Ricava le ore giornaliere standard dell'operatore dal suo programma lavorativo
 * (default 8h/giorno se non specificato).
 */
export function getOperatorDailyHours(operator?: any): number {
    if (!operator?.workSchedule) return 8;
    const dayHours = Object.values(operator.workSchedule)
        .map((d: any) => Number(d?.totalHours) || 0)
        .filter((h: number) => h > 0);
    if (dayHours.length === 0) return 8;
    const avg = dayHours.reduce((sum, h) => sum + h, 0) / dayHours.length;
    return roundLeaveValue(avg) || 8;
}

/**
 * Formatta le ore di ferie mostrando prima le ore totali e tra parentesi
 * la scomposizione in giorni e ore residue (es. "85 h (10 gg e 5 h)").
 */
export function formatFerieHoursWithDays(hoursVal: number, operator?: any): string {
    const total = roundLeaveValue(hoursVal);
    if (total === 0) return '0 h (0 gg)';

    const dailyHours = getOperatorDailyHours(operator);
    const sign = total < 0 ? '-' : '';
    const absTotal = Math.abs(total);
    const days = Math.floor(absTotal / dailyHours);
    const remHours = roundLeaveValue(absTotal - days * dailyHours);

    if (days > 0 && remHours > 0) {
        return `${sign}${absTotal} h (${sign}${days} gg e ${remHours} h)`;
    }
    if (days > 0) {
        return `${sign}${absTotal} h (${sign}${days} gg)`;
    }
    return `${sign}${absTotal} h`;
}

/**
 * Calcola quante ore di ferie per giorno dell'intervallo consuma una richiesta ferie.
 */
export function computeFerieHoursForInterval(start: Date, end: Date, operator?: any): number {
    const safeEnd = end < start ? start : end;
    const days = eachDayOfInterval({ start, end: safeEnd });
    const fallbackDaily = getOperatorDailyHours(operator);
    let totalHours = 0;
    for (const day of days) {
        const sched = operator ? getScheduleForDate(operator, day) : undefined;
        totalHours += Number(sched?.totalHours) || fallbackDaily;
    }
    return roundLeaveValue(totalHours);
}

/**
 * Calcola quante ore di ferie o ore di permesso consuma una richiesta.
 * Le richieste di permesso recuperate dagli straordinari non scalano il monte ore permessi.
 */
export function computeRequestLeaveUsage(
    req: {
        type?: string;
        startDate?: any;
        endDate?: any;
        hours?: number;
        deductFromOvertime?: boolean;
    },
    operator?: any
): { ferieHours: number; permessiHours: number } {
    if (!req) return { ferieHours: 0, permessiHours: 0 };

    if (req.type === 'ferie') {
        if (Number(req.hours) > 0) {
            return { ferieHours: roundLeaveValue(Number(req.hours)), permessiHours: 0 };
        }
        const start = req.startDate?.toDate
            ? req.startDate.toDate()
            : (req.startDate instanceof Date ? req.startDate : new Date());
        const endRaw = req.endDate?.toDate
            ? req.endDate.toDate()
            : (req.endDate instanceof Date ? req.endDate : start);
        const ferieHours = computeFerieHoursForInterval(start, endRaw, operator);
        return { ferieHours, permessiHours: 0 };
    }

    if (req.type === 'permesso' && !req.deductFromOvertime) {
        return { ferieHours: 0, permessiHours: roundLeaveValue(Number(req.hours) || 0) };
    }

    return { ferieHours: 0, permessiHours: 0 };
}

/**
 * Applica automaticamente la maturazione mensile delle ferie (in ore) e dei permessi (in ore)
 * sul documento dell'operatore quando cambia il mese, in modo atomico e persistente.
 * I saldi restano salvati su `app-users/{operatorId}` e non vengono intaccati dalla pulizia dei mesi passati.
 */
export async function syncMonthlyLeaveAccrual(
    firestore: Firestore,
    operator: { id: string } & LeaveBalanceFields
): Promise<boolean> {
    if (!firestore || !operator?.id) return false;

    const currentYM = getCurrentYearMonth();
    const ferieAccrual = Number(operator.ferieMonthlyAccrual) || 0;
    const permessiAccrual = Number(operator.permessiMonthlyAccrual) || 0;

    const needsFerieInit = ferieAccrual > 0 && !operator.lastFerieAccrualMonth;
    const needsFerieAccrual = ferieAccrual > 0 && !!operator.lastFerieAccrualMonth && operator.lastFerieAccrualMonth < currentYM;
    const needsPermessiInit = permessiAccrual > 0 && !operator.lastPermessiAccrualMonth;
    const needsPermessiAccrual = permessiAccrual > 0 && !!operator.lastPermessiAccrualMonth && operator.lastPermessiAccrualMonth < currentYM;

    if (!needsFerieInit && !needsFerieAccrual && !needsPermessiInit && !needsPermessiAccrual) {
        return false;
    }

    const opRef = doc(firestore, 'app-users', operator.id);
    let updated = false;

    await runTransaction(firestore, async (tx) => {
        const snap = await tx.get(opRef);
        if (!snap.exists()) return;
        const data = snap.data() as LeaveBalanceFields;
        const patch: Record<string, any> = {};

        const liveFerieAccrual = Number(data.ferieMonthlyAccrual) || 0;
        if (liveFerieAccrual > 0) {
            if (!data.lastFerieAccrualMonth) {
                patch.lastFerieAccrualMonth = currentYM;
            } else if (data.lastFerieAccrualMonth < currentYM) {
                const diff = monthsBetweenYM(data.lastFerieAccrualMonth, currentYM);
                if (diff > 0) {
                    const currentBal = Number(data.ferieBalance) || 0;
                    patch.ferieBalance = roundLeaveValue(currentBal + diff * liveFerieAccrual);
                    patch.lastFerieAccrualMonth = currentYM;
                }
            }
        }

        const livePermessiAccrual = Number(data.permessiMonthlyAccrual) || 0;
        if (livePermessiAccrual > 0) {
            if (!data.lastPermessiAccrualMonth) {
                patch.lastPermessiAccrualMonth = currentYM;
            } else if (data.lastPermessiAccrualMonth < currentYM) {
                const diff = monthsBetweenYM(data.lastPermessiAccrualMonth, currentYM);
                if (diff > 0) {
                    const currentBal = Number(data.permessiBalance) || 0;
                    patch.permessiBalance = roundLeaveValue(currentBal + diff * livePermessiAccrual);
                    patch.lastPermessiAccrualMonth = currentYM;
                }
            }
        }

        if (Object.keys(patch).length > 0) {
            tx.update(opRef, patch);
            updated = true;
        }
    });

    return updated;
}

/**
 * Aggiorna in modo atomico il saldo ferie (ore) e/o permessi (ore) dell'operatore.
 * Passare valori negativi per scalare, positivi per riaccreditare.
 */
export async function adjustOperatorLeaveBalance(
    firestore: Firestore,
    operatorId: string,
    delta: { ferieHours?: number; permessiHours?: number; rolHours?: number; bancaOreHours?: number }
): Promise<void> {
    if (!firestore || !operatorId) return;
    const ferieDelta = roundLeaveValue(delta.ferieHours || 0);
    const permessiDelta = roundLeaveValue(delta.permessiHours || 0);
    const rolDelta = roundLeaveValue(delta.rolHours || 0);
    const bancaDelta = roundLeaveValue(delta.bancaOreHours || 0);
    if (ferieDelta === 0 && permessiDelta === 0 && rolDelta === 0 && bancaDelta === 0) return;

    const opRef = doc(firestore, 'app-users', operatorId);
    await runTransaction(firestore, async (tx) => {
        const snap = await tx.get(opRef);
        if (!snap.exists()) return;
        const data = snap.data() as LeaveBalanceFields;
        const patch: Record<string, any> = {};

        if (ferieDelta !== 0) {
            patch.ferieBalance = roundLeaveValue((Number(data.ferieBalance) || 0) + ferieDelta);
        }
        if (permessiDelta !== 0) {
            patch.permessiBalance = roundLeaveValue((Number(data.permessiBalance) || 0) + permessiDelta);
        }
        if (rolDelta !== 0) {
            patch.rolBalance = roundLeaveValue((Number(data.rolBalance) || 0) + rolDelta);
        }
        if (bancaDelta !== 0) {
            patch.bancaOreBalance = roundLeaveValue((Number(data.bancaOreBalance) || 0) + bancaDelta);
        }
        tx.update(opRef, patch);
    });
}
