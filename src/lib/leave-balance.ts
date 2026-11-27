import { doc, runTransaction, type Firestore } from 'firebase/firestore';
import { eachDayOfInterval, format } from 'date-fns';

export interface LeaveBalanceFields {
    ferieBalance?: number;
    ferieMonthlyAccrual?: number;
    lastFerieAccrualMonth?: string;
    permessiBalance?: number;
    permessiMonthlyAccrual?: number;
    lastPermessiAccrualMonth?: string;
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
 * Calcola quanti giorni di ferie o ore di permesso consuma una richiesta.
 * Le richieste di permesso recuperate dagli straordinari non scalano il monte ore permessi.
 */
export function computeRequestLeaveUsage(req: {
    type?: string;
    startDate?: any;
    endDate?: any;
    hours?: number;
    deductFromOvertime?: boolean;
}): { ferieDays: number; permessiHours: number } {
    if (!req) return { ferieDays: 0, permessiHours: 0 };

    if (req.type === 'ferie') {
        const start = req.startDate?.toDate
            ? req.startDate.toDate()
            : (req.startDate instanceof Date ? req.startDate : new Date());
        const endRaw = req.endDate?.toDate
            ? req.endDate.toDate()
            : (req.endDate instanceof Date ? req.endDate : start);
        const end = endRaw < start ? start : endRaw;
        const days = Math.max(1, eachDayOfInterval({ start, end }).length);
        return { ferieDays: days, permessiHours: 0 };
    }

    if (req.type === 'permesso' && !req.deductFromOvertime) {
        return { ferieDays: 0, permessiHours: roundLeaveValue(Number(req.hours) || 0) };
    }

    return { ferieDays: 0, permessiHours: 0 };
}

/**
 * Applica automaticamente la maturazione mensile delle ferie (in giorni) e dei permessi (in ore)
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
 * Aggiorna in modo atomico il saldo ferie (giorni) e/o permessi (ore) dell'operatore.
 * Passare valori negativi per scalare, positivi per riaccreditare.
 */
export async function adjustOperatorLeaveBalance(
    firestore: Firestore,
    operatorId: string,
    delta: { ferieDays?: number; permessiHours?: number }
): Promise<void> {
    if (!firestore || !operatorId) return;
    const ferieDelta = roundLeaveValue(delta.ferieDays || 0);
    const permessiDelta = roundLeaveValue(delta.permessiHours || 0);
    if (ferieDelta === 0 && permessiDelta === 0) return;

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
        tx.update(opRef, patch);
    });
}
