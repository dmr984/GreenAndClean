// src/lib/calculations.ts

import { Timestamp } from 'firebase/firestore';
import { format, getDay, startOfMonth, endOfMonth, isWithinInterval, eachDayOfInterval, isSameDay, set, startOfDay, addDays, subDays, parse, endOfDay as dateFnsEndOfDay, isSunday, startOfWeek } from 'date-fns';
import { isPublicHoliday } from '@/lib/holidays';
import { it } from 'date-fns/locale';

// Helper to safely parse employment start date from various formats
export const parseEmploymentStartDate = (val: any): Date | undefined => {
    if (!val) return undefined;
    if (typeof val.toDate === 'function') {
        try { return val.toDate(); } catch (e) { return undefined; }
    }
    if (val instanceof Date) return isNaN(val.getTime()) ? undefined : val;
    if (typeof val === 'string') {
        const d = new Date(val.includes('T') ? val : val + 'T00:00:00');
        return isNaN(d.getTime()) ? undefined : d;
    }
    if (typeof val === 'number') {
        const d = new Date(val);
        return isNaN(d.getTime()) ? undefined : d;
    }
    if (val.seconds !== undefined) {
        const d = new Date(val.seconds * 1000);
        return isNaN(d.getTime()) ? undefined : d;
    }
    return undefined;
};

// Helper to safely convert any date/timestamp representation to Date
export const toSafeDate = (val: any): Date | undefined => {
    if (!val) return undefined;
    if (typeof val.toDate === 'function') {
        try { 
            const d = val.toDate();
            return isNaN(d.getTime()) ? undefined : d;
        } catch (e) { 
            return undefined; 
        }
    }
    if (val instanceof Date) return isNaN(val.getTime()) ? undefined : val;
    if (typeof val === 'string') {
        const d = new Date(val.includes('T') ? val : val + 'T00:00:00');
        return isNaN(d.getTime()) ? undefined : d;
    }
    if (typeof val === 'number') {
        const d = new Date(val);
        return isNaN(d.getTime()) ? undefined : d;
    }
    if (val.seconds !== undefined) {
        const d = new Date(val.seconds * 1000);
        return isNaN(d.getTime()) ? undefined : d;
    }
    return undefined;
};

// Type Definitions
type DayOfWeek = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';
const dayIndexToName: DayOfWeek[] = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

type DailySchedule = {
    totalHours?: number;
    startTime?: string;
    endTime?: string;
    breakMinutes?: number;
};

type WorkSchedule = {
    [key in DayOfWeek]?: DailySchedule;
};

type Operator = {
    id: string;
    username?: string;
    firstName?: string;
    lastName?: string;
    workSchedule: WorkSchedule;
    entryTolerance?: number;
    ordinaryHalfHourTrigger?: number;
    ordinaryHourTrigger?: number;
    scheduleType?: 'daily' | 'weekly' | 'monthly';
    weeklyContractualHours?: number;
    monthlyContractualHours?: number;
    overtimeHalfHourTrigger?: number;
    overtimeHourTrigger?: number;
    salaryType?: 'hourly' | 'fixed';
    hourlyRate?: number;
    overtimeRate?: number;
    fixedSalary?: number;
    sickLeaveRate?: number;
    employmentStartDate?: Timestamp;
};

type Timbratura = {
    id: string;
    type: 'entrata' | 'pausa' | 'fine_pausa' | 'uscita';
    timestamp: Timestamp;
    status: 'sospesa' | 'confermata' | 'rifiutata';
    isOvertime?: boolean;
    isAuto?: boolean;
    ignoreContractualStart?: boolean;
    makeupOfDay?: string | null; // ISO date string 'YYYY-MM-DD'
    shiftId?: string;
    approvedOrdinaryHours?: number; // Manually approved hours
    approvedOvertimeHours?: number;  // Manually approved hours
    customReferenceStart?: string | null;
    manualReferenceStart?: string | null;
    manualReferenceEnd?: string | null;
};

type Request = {
    id: string;
    type: 'ferie' | 'permesso' | 'malattia' | 'straordinario' | 'recupero_straordinari' | 'assenza' | 'anticipo' | 'festivita';
    status: 'approvato';
    startDate: Timestamp;
    endDate: Timestamp;
    hours?: number;
    amount?: number;
    isPaid?: boolean;
    festivitaSubType?: 'goduta' | 'non_goduta';
    deductFromOvertime?: boolean;
    associatedShiftId?: string;
    dailyCosts?: { [date: string]: number };
};

export type DailyNote = {
    date: string;
    note?: string; // Legacy field, keeping for compatibility if used
    privateNote?: string;
    publicNote?: string;
    showOnMonthlyReport?: boolean;
    showOnEOMReport?: boolean;
};


type Shift = {
    date: Date;
    events: Timbratura[];
    contractualHours: number;
    workedMinutes: number;
    ordinaryMinutes: number;
    overtimeMinutes: number;
    isPureOvertime: boolean;
};


type SingleShiftBlock = {
    events: Timbratura[];
    calculationStart?: Date;
    calculationEnd?: Date;
};

export type DailyDetail = {
    date: Date;
    status: 'lavorato' | 'ferie' | 'malattia' | 'mancata_timbratura' | 'riposo' | 'festa' | 'in_corso' | 'recupero_effettuato' | 'vuoto';
    shift: {
        allShifts?: SingleShiftBlock[];
        events: Timbratura[];
        contractualHours: number;
        ordinaryHours: number;
        overtimeHours: number;
        permissionHours: number;
        recuperoHours: number;
        calculationStart?: Date;
        calculationEnd?: Date;
    } | null;
    request: Request | null;
    note?: DailyNote;
    makeupPerformedFor?: string;
    makeupActivityFor?: string[];
    makeupPerformedHours?: number;
};


export type MonthlySummary = {
    ordinaryWorkedDays: number;
    ordinaryHours: number;
    overtimeHours: number;
    ferieCost: number; 
    permessoCost: number;
    absenceDays: number;
    malattiaCost: number;
    ferieDays: number;
    ferieHours: number;
    permessoHours: number;
    malattiaDays: number;
    festiveHours: number;
    estimatedTotalCost: number;
    expectedMonthlyHours: number;
    netExpectedHours?: number;
    recuperoStraordinariHours?: number;
    isPermessoDeductedFromOvertime?: boolean;
    totalDueOverride?: number;
    anticipiAmount?: number;
    festivitaCost?: number;
};

export const roundOrdinaryHours = (minutes: number): number => {
    if (minutes <= 0) return 0;
    const totalHalfHours = Math.floor(minutes / 30);
    const remainingMinutes = minutes % 30;
    return (totalHalfHours / 2) + (remainingMinutes >= 25 ? 0.5 : 0);
};


export const roundOvertimeHours = (minutes: number, halfHourTrigger: number = 25, hourTrigger: number = 45): number => {
    if (minutes <= 0) return 0;
    
    const totalHours = Math.floor(minutes / 60);
    const extraMinutes = minutes % 60;
    
    let extraHours = 0;
    if (extraMinutes >= hourTrigger) {
        extraHours = 1;
    } else if (extraMinutes >= halfHourTrigger) {
        extraHours = 0.5;
    }
    
    return totalHours + extraHours;
};

export const calculatePureOvertime = (
    shift: {
        events: { type: string, timestamp: Timestamp, manualReferenceStart?: string | null, manualReferenceEnd?: string | null }[];
        manualReferenceStart?: string | null;
        manualReferenceEnd?: string | null;
    },
    operator: Operator,
    manualBreak?: { start: string, end: string }
): number => {
    const clockInEvent = shift.events.find(e => e.type === 'entrata');
    const clockOutEvent = shift.events.find(e => e.type === 'uscita');

    if (!clockInEvent || !clockOutEvent) return 0;
    
    const clockInTime = clockInEvent.timestamp.toDate();
    const clockOutTime = clockOutEvent.timestamp.toDate();
    const schedule = getScheduleForDate(operator, clockInTime);

    const manualRefStart = (shift.manualReferenceStart || clockInEvent.manualReferenceStart || '').trim();
    const manualRefEnd = (shift.manualReferenceEnd || clockInEvent.manualReferenceEnd || clockOutEvent.manualReferenceEnd || '').trim();
    const hasManualRef = Boolean(
        (manualRefStart && /^\d{1,2}:\d{2}$/.test(manualRefStart)) ||
        (manualRefEnd && /^\d{1,2}:\d{2}$/.test(manualRefEnd))
    );

    let referenceStartTime = clockInTime;
    let referenceEndTime = clockOutTime;

    if (manualRefStart && /^\d{1,2}:\d{2}$/.test(manualRefStart)) {
        const [h, m] = manualRefStart.split(':').map(Number);
        referenceStartTime = set(clockInTime, { hours: h, minutes: m, seconds: 0, milliseconds: 0 });
    } else if (schedule?.startTime) {
        const [h, m] = schedule.startTime.split(':').map(Number);
        const contractualStart = set(clockInTime, { hours: h, minutes: m, seconds: 0, milliseconds: 0 });
        if (clockInTime < contractualStart) {
            referenceStartTime = contractualStart;
        }
    }

    if (manualRefEnd && /^\d{1,2}:\d{2}$/.test(manualRefEnd)) {
        const [h, m] = manualRefEnd.split(':').map(Number);
        referenceEndTime = set(clockOutTime, { hours: h, minutes: m, seconds: 0, milliseconds: 0 });
    }
    
    let breakDurationMillis = 0;
    if (manualBreak) {
        const createTimestamp = (time: string): Date => {
            const [h,m] = time.split(':').map(Number);
            return set(clockInTime, { hours: h, minutes: m });
        }
        breakDurationMillis = createTimestamp(manualBreak.end).getTime() - createTimestamp(manualBreak.start).getTime();
    } else {
        let breakStartTs: Timestamp | null = null;
        const sortedEvents = [...shift.events].sort((a,b) => a.timestamp.toMillis() - b.timestamp.toMillis());
        for (const e of sortedEvents) {
            if (e.type === 'pausa') breakStartTs = e.timestamp;
            if (e.type === 'fine_pausa' && breakStartTs) {
                breakDurationMillis += e.timestamp.toMillis() - breakStartTs.toMillis();
                breakStartTs = null;
            }
        }
    }

    const effectiveMillis = referenceEndTime.getTime() - referenceStartTime.getTime() - breakDurationMillis;
    const effectiveMinutes = effectiveMillis > 0 ? Math.floor(effectiveMillis / (1000 * 60)) : 0;

    if (hasManualRef) {
        return Number((effectiveMinutes / 60).toFixed(2));
    }

    return roundOvertimeHours(effectiveMinutes, operator.overtimeHalfHourTrigger, operator.overtimeHourTrigger);
}



export const getScheduleForDate = (operator: Operator | undefined | null, date: Date): DailySchedule | undefined => {
    if (!operator || !operator.workSchedule) return undefined;
    const dayName = dayIndexToName[getDay(date)];
    
    // Check if workScheduleHistory exists
    const history = (operator as any).workScheduleHistory;
    if (history && Array.isArray(history) && history.length > 0) {
        const sortedHistory = [...history].sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
        const dateStr = format(date, 'yyyy-MM-dd');
        const activeHistoryItem = sortedHistory.find(h => h.effectiveDate <= dateStr);
        if (activeHistoryItem && activeHistoryItem.workSchedule && activeHistoryItem.workSchedule[dayName]) {
            return activeHistoryItem.workSchedule[dayName];
        }
    }

    const currentDaySchedule = operator.workSchedule[dayName];
    const dateStr = format(date, 'yyyy-MM-dd');
    
    // The 14:30 reference start time prior to July 17 applies ONLY to Francesco Marino
    const isFrancescoMarino = 
        (operator.firstName?.trim().toLowerCase() === 'francesco' && operator.lastName?.trim().toLowerCase() === 'marino') ||
        operator.username?.trim().toLowerCase().includes('francesco') ||
        (operator as any).name?.trim().toLowerCase().includes('francesco marino');

    if (isFrancescoMarino && dateStr <= '2026-07-16') {
        return {
            totalHours: currentDaySchedule?.totalHours || 4,
            startTime: '14:30',
            endTime: '18:30',
            breakMinutes: currentDaySchedule?.breakMinutes || 0
        };
    }
    
    return currentDaySchedule;
};

export const getReferenceTimes = (
    operator: Operator | undefined | null,
    date: Date,
    entry?: any,
    exit?: any
): { refStartTime: string | null; refEndTime: string | null } => {
    const schedule = getScheduleForDate(operator, date);

    const hasValidEntry = Boolean(entry?.timestamp?.toDate || entry?.timestamp instanceof Date);
    const hasValidExit = Boolean(exit && !exit.isAuto && (exit?.timestamp?.toDate || exit?.timestamp instanceof Date));

    // Se esistono sia entrata che uscita effettiva, usa esattamente calculationStart e calculationEnd
    // di calculateShiftDetails (stesso identico calcolo di GreenAndClean)
    if (hasValidEntry && hasValidExit) {
        const normalizedEntry = {
            ...entry,
            type: 'entrata' as const,
            timestamp: entry.timestamp?.toDate ? entry.timestamp : Timestamp.fromDate(entry.timestamp),
        };
        const normalizedExit = {
            ...exit,
            type: 'uscita' as const,
            timestamp: exit.timestamp?.toDate ? exit.timestamp : Timestamp.fromDate(exit.timestamp),
        };
        const { calculationStart, calculationEnd } = calculateShiftDetails(
            [normalizedEntry, normalizedExit] as any,
            schedule,
            Boolean(entry?.ignoreContractualStart),
            operator || undefined
        );
        return {
            refStartTime: calculationStart ? format(calculationStart, 'HH:mm') : null,
            refEndTime: calculationEnd ? format(calculationEnd, 'HH:mm') : null,
        };
    }

    let refStartTime: string | null = null;
    let refEndTime: string | null = null;

    if (hasValidEntry) {
        const normalizedEntry = {
            ...entry,
            type: 'entrata' as const,
            timestamp: entry.timestamp?.toDate ? entry.timestamp : Timestamp.fromDate(entry.timestamp),
        };
        const { calculationStart } = calculateShiftDetails(
            [normalizedEntry, { ...normalizedEntry, type: 'uscita' as const }] as any,
            schedule,
            Boolean(entry?.ignoreContractualStart),
            operator || undefined
        );
        if (calculationStart) {
            refStartTime = format(calculationStart, 'HH:mm');
        }
    }

    if (!refStartTime) {
        if (entry && entry.manualReferenceStart) {
            refStartTime = entry.manualReferenceStart;
        } else if (entry && entry.customReferenceStart) {
            refStartTime = entry.customReferenceStart;
        } else if (schedule?.startTime) {
            refStartTime = schedule.startTime;
        }
    }

    if (entry?.manualReferenceEnd || exit?.manualReferenceEnd) {
        refEndTime = entry?.manualReferenceEnd || exit?.manualReferenceEnd;
    } else if (schedule?.endTime) {
        refEndTime = schedule.endTime;
    } else if (refStartTime && schedule?.totalHours) {
        const [h, m] = refStartTime.split(':').map(Number);
        const totalMinutes = h * 60 + m + Math.round(schedule.totalHours * 60) + (schedule.breakMinutes || 0);
        const endH = Math.floor(totalMinutes / 60) % 24;
        const endM = totalMinutes % 60;
        refEndTime = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
    }

    return { refStartTime, refEndTime };
};


export const calculateShiftDetails = (
    events: Timbratura[], 
    schedule: DailySchedule | undefined, 
    ignoreContractualStart: boolean = false, 
    operator?: Operator
): { workedMinutes: number, calculationStart: Date | null, calculationEnd: Date | null, breakMinutes: number, contractualEndTime: Date | null, earlyOvertimeHours: number, hasManualReference: boolean } => {
    const clockInEvent = events.find(e => e.type === 'entrata');
    const clockOutEvent = events.find(e => e.type === 'uscita');

    if (!clockInEvent || !clockOutEvent) return { workedMinutes: 0, calculationStart: null, calculationEnd: null, breakMinutes: 0, contractualEndTime: null, earlyOvertimeHours: 0, hasManualReference: false };

    const clockInTime = clockInEvent.timestamp.toDate();
    let calculationStartTime = clockInTime;

    const rawManualRefStart = ((clockInEvent as any).manualReferenceStart || '').trim();
    const rawManualRefEnd = (((clockInEvent as any).manualReferenceEnd || (clockOutEvent as any).manualReferenceEnd) || '').trim();
    const isValidTimeStr = (t: string) => /^\d{1,2}:\d{2}$/.test(t);
    const hasManualStart = isValidTimeStr(rawManualRefStart);
    const hasManualEnd = isValidTimeStr(rawManualRefEnd);
    const hasManualReference = hasManualStart || hasManualEnd;
    
    // Check early morning entrance rules:
    // Before 05:30 -> 2 hours overtime
    // Before 06:30 (between 05:30 and 06:29) -> 1 hour overtime
    const clockInMinutesOfDay = clockInTime.getHours() * 60 + clockInTime.getMinutes();
    let earlyOvertimeHours = 0;
    if (!hasManualStart) {
        if (clockInMinutesOfDay < 5 * 60 + 30) { // before 05:30
            earlyOvertimeHours = 2;
        } else if (clockInMinutesOfDay < 6 * 60 + 30) { // before 06:30
            earlyOvertimeHours = 1;
        }
    }

    const effectiveSchedule = (operator && clockInTime) ? getScheduleForDate(operator, clockInTime) : schedule;
    const customRefStart = (clockInEvent as any).customReferenceStart;
    const activeStartTime = customRefStart || effectiveSchedule?.startTime;

    // 1. Determine Calculation Start Time
    if (hasManualStart) {
        // Exact manual reference start time: bypasses tolerance, contractual start, and :00/:30 rounding
        const [h, m] = rawManualRefStart.split(':').map(Number);
        calculationStartTime = set(clockInTime, { hours: h, minutes: m, seconds: 0, milliseconds: 0 });
    } else if (earlyOvertimeHours > 0) {
        if (activeStartTime && !ignoreContractualStart) {
            const [h, m] = activeStartTime.split(':').map(Number);
            calculationStartTime = set(clockInTime, { hours: h, minutes: m, seconds: 0, milliseconds: 0 });
        } else {
            calculationStartTime = set(clockInTime, { hours: 8, minutes: 0, seconds: 0, milliseconds: 0 });
        }
    } else if (activeStartTime && !ignoreContractualStart) {
        // --- Logic for operators WITH a contractual start time ---
        const [h, m] = activeStartTime.split(':').map(Number);
        const contractualStartDateTime = set(clockInTime, { hours: h, minutes: m, seconds: 0, milliseconds: 0 });

        const minutesLate = (clockInTime.getTime() - contractualStartDateTime.getTime()) / (1000 * 60);

        const activeEntryTolerance = operator?.entryTolerance ?? 15;

        if (minutesLate <= activeEntryTolerance) { // Includes clocking in early, up to tolerance
            calculationStartTime = contractualStartDateTime;
        } else {
            // If more than tolerance late, round to the next half hour
            const roundedTime = set(clockInTime, { seconds: 0, milliseconds: 0 });
            if (roundedTime.getMinutes() > 30) {
                roundedTime.setHours(roundedTime.getHours() + 1, 0);
            } else {
                roundedTime.setMinutes(30);
            }
            calculationStartTime = roundedTime;
        }
    } else {
        // --- Universal rounding logic for operators WITHOUT a contractual start time ---
        const minutes = clockInTime.getMinutes();
        const roundedTime = set(clockInTime, { seconds: 0, milliseconds: 0 });

        if (minutes > 0 && minutes <= 15) {
            roundedTime.setMinutes(0);
        } else if (minutes > 15 && minutes <= 45) {
            roundedTime.setMinutes(30);
        } else if (minutes > 45) {
            roundedTime.setHours(roundedTime.getHours() + 1, 0);
        }
        calculationStartTime = roundedTime;
    }
    
    const clockOutTime = clockOutEvent.timestamp.toDate();

    // 2. Determine Calculation End Time
    const clockOutMinutes = clockOutTime.getMinutes();
    let calculationEndTime = set(clockOutTime, { seconds: 0, milliseconds: 0 });

    // 3. Determine Contractual End Time first, to check if it's overtime
    let contractualEndTime: Date | null = null;
    if (schedule) {
       const breakDuration = schedule.breakMinutes || 0;
       if (schedule.endTime) {
            const [h, m] = schedule.endTime.split(':').map(Number);
            contractualEndTime = set(clockInTime, { hours: h, minutes: m, seconds: 0, milliseconds: 0 });
        } else if (schedule.totalHours) {
            let startBaseForEnd = calculationStartTime;
            if (schedule.startTime) {
                 const [h, m] = schedule.startTime.split(':').map(Number);
                 startBaseForEnd = set(clockInTime, { hours: h, minutes: m, seconds: 0, milliseconds: 0 });
            }
            contractualEndTime = new Date(startBaseForEnd.getTime() + (schedule.totalHours * 60 + breakDuration) * 60 * 1000);
        }
    }

    if (hasManualEnd) {
        // Exact manual reference end time: bypasses :00/:30 rounding triggers
        const [h, m] = rawManualRefEnd.split(':').map(Number);
        calculationEndTime = set(clockOutTime, { hours: h, minutes: m, seconds: 0, milliseconds: 0 });
    } else {
        const isMonteOre = operator?.scheduleType === 'monthly' || operator?.scheduleType === 'weekly';
        const isOvertimeExit = isMonteOre ? false : (contractualEndTime ? clockOutTime > contractualEndTime : false);
        
        // Choose which triggers to use
        const hTrigger = isOvertimeExit ? (operator?.overtimeHourTrigger ?? 45) : (operator?.ordinaryHourTrigger ?? 45);
        const hhTrigger = isOvertimeExit ? (operator?.overtimeHalfHourTrigger ?? 25) : (operator?.ordinaryHalfHourTrigger ?? 25);

        if (clockOutMinutes >= hTrigger) {
            calculationEndTime.setHours(calculationEndTime.getHours() + 1, 0);
        } else if (clockOutMinutes >= hhTrigger) {
            calculationEndTime.setMinutes(30);
        } else {
            calculationEndTime.setMinutes(0);
        }
    }

    // 4. Calculate Break Duration
    let breakDurationMillis = 0;
    let breakStartTs: Timestamp | null = null;
    const sortedEvents = [...events].sort((a,b) => a.timestamp.toMillis() - b.timestamp.toMillis());
    for (const e of sortedEvents) {
        if (e.type === 'pausa') breakStartTs = e.timestamp;
        if (e.type === 'fine_pausa' && breakStartTs) {
            breakDurationMillis += e.timestamp.toMillis() - breakStartTs.toMillis();
            breakStartTs = null;
        }
    }

    // 5. Calculate Total Worked Milliseconds from the correct start time
    const totalMillis = calculationEndTime.getTime() - calculationStartTime.getTime();
    const workedMillis = totalMillis > 0 ? totalMillis - breakDurationMillis : 0;
    const workedMinutes = workedMillis > 0 ? Math.floor(workedMillis / (1000 * 60)) : 0;

    return { 
        workedMinutes,
        calculationStart: calculationStartTime,
        calculationEnd: calculationEndTime,
        breakMinutes: Math.floor(breakDurationMillis / 60000),
        contractualEndTime: contractualEndTime,
        earlyOvertimeHours,
        hasManualReference
    };
};

export const calculateHours = (
    shift: { date?: Date, events?: Timbratura[] } | Timbratura[], 
    schedule: DailySchedule | undefined, 
    ignoreContractualStart: boolean = false, 
    operator?: Operator,
    ignoreApprovedOverride: boolean = false
): { ordinary: number, overtime: number, leave: number, worked: number, break: number, calculationStart: Date | null, calculationEnd: Date | null, hasManualReference: boolean } => {
    const rawEvents: Timbratura[] = Array.isArray(shift) ? shift : (shift?.events || []);
    const clockInEvent = rawEvents.find(e => e.type === 'entrata');
    
    // Check if the shift was manually approved with specific hours
    if (!ignoreApprovedOverride && clockInEvent?.status === 'confermata' && typeof clockInEvent.approvedOrdinaryHours === 'number') {
        const approvedOrdinary = clockInEvent.approvedOrdinaryHours || 0;
        const approvedOvertime = clockInEvent.approvedOvertimeHours || 0;
        // Still calculate the real worked minutes for display
        const { workedMinutes, breakMinutes, calculationStart, calculationEnd, hasManualReference } = calculateShiftDetails(rawEvents, schedule, ignoreContractualStart, operator);
        
        return {
            ordinary: approvedOrdinary,
            overtime: approvedOvertime,
            leave: 0, // When manually setting hours, we assume leave is handled separately
            worked: workedMinutes,
            break: breakMinutes,
            calculationStart,
            calculationEnd,
            hasManualReference,
        };
    }

    const { workedMinutes, breakMinutes, calculationStart, calculationEnd, earlyOvertimeHours, hasManualReference } = calculateShiftDetails(rawEvents, schedule, ignoreContractualStart, operator);
    
    const isMonteOre = operator?.scheduleType === 'monthly' || operator?.scheduleType === 'weekly';
    const contractualHours = (isMonteOre ? Infinity : schedule?.totalHours) || 0;
    const contractualMinutes = contractualHours * 60;
    const isMakeupShift = !!clockInEvent?.makeupOfDay;
    const isWorkDay = isMakeupShift || contractualHours > 0;
    
    if (!isWorkDay && !isMonteOre) {
        const overtime = hasManualReference
            ? Number((workedMinutes / 60).toFixed(2))
            : roundOvertimeHours(workedMinutes, operator?.overtimeHalfHourTrigger, operator?.overtimeHourTrigger) + (earlyOvertimeHours || 0);
        return { ordinary: 0, overtime, leave: 0, worked: workedMinutes, break: breakMinutes, calculationStart, calculationEnd, hasManualReference };
    }

    const ordinaryMinutes = Math.min(workedMinutes, contractualMinutes);
    const overtimeMinutes = Math.max(0, workedMinutes - contractualMinutes);
    const ordinaryHours = hasManualReference
        ? Number((ordinaryMinutes / 60).toFixed(2))
        : roundOrdinaryHours(ordinaryMinutes); // Internally handles half-hour blocks based on exact workedMinutes
    const overtimeHours = hasManualReference
        ? Number((overtimeMinutes / 60).toFixed(2))
        : roundOvertimeHours(overtimeMinutes, operator?.overtimeHalfHourTrigger, operator?.overtimeHourTrigger) + (earlyOvertimeHours || 0);
    
    // Monthly/Weekly workers never accrue daily leave (Infinity check prevents it)
    const leaveHours = (!isMonteOre && isWorkDay && ordinaryHours < contractualHours)
        ? Number((contractualHours - ordinaryHours).toFixed(2))
        : 0;

    return { 
        ordinary: ordinaryHours, 
        overtime: overtimeHours, 
        leave: leaveHours,
        worked: workedMinutes,
        break: breakMinutes,
        calculationStart,
        calculationEnd,
        hasManualReference
    };
};


export const processMonthlyData = (
    currentMonth: Date,
    operator: Operator,
    data: { 
        timbrature: Timbratura[], 
        requests: Request[], 
        dailyNotes?: DailyNote[], 
        straordinari?: { 
            id: string; 
            events: { type: 'entrata' | 'pausa' | 'fine_pausa' | 'uscita'; timestamp: Timestamp; manualReferenceStart?: string | null; manualReferenceEnd?: string | null }[]; 
            status: 'in_corso' | 'in_attesa_di_approvazione' | 'approvato' | 'rifiutato'; 
            date: Timestamp; 
            approvedHours?: number;
            manualReferenceStart?: string | null;
            manualReferenceEnd?: string | null;
        }[],
        employmentStartDate?: Date,
        overrides?: any
    },
    employmentStartDateOverride?: Date
): { monthlySummary: MonthlySummary, dailyDetails: DailyDetail[] } => {
    
    const monthInterval = { start: startOfMonth(currentMonth), end: endOfMonth(currentMonth) };
    const today = startOfDay(new Date());

    // Prioritize explicitly passed start date, otherwise use operator field if it exists
    const effectiveEmploymentStartDate = parseEmploymentStartDate(employmentStartDateOverride || data.employmentStartDate || operator.employmentStartDate);

    const detailsMap = new Map<string, DailyDetail>();
    const allDaysOfMonth = eachDayOfInterval(monthInterval);

    allDaysOfMonth.forEach(day => {
        const dayISO = startOfDay(day).toISOString();
        detailsMap.set(dayISO, {
            date: day,
            status: 'vuoto', // Initial status
            shift: null,
            request: null,
        });
    });

    const allTimbrature = data.timbrature.filter(t => t.timestamp && typeof t.timestamp.toDate === 'function' && t.status !== 'rifiutata');
    
    const modernEvents = allTimbrature.filter(e => e.shiftId);
    const legacyEvents = allTimbrature.filter(e => !e.shiftId);

    const shiftsToProcess: { events: Timbratura[], date: Date }[] = [];

    // Process modern events by shiftId
    const modernShiftsById: { [id: string]: Timbratura[] } = {};
    modernEvents.forEach(timbratura => {
        if (timbratura.shiftId) {
            if (!modernShiftsById[timbratura.shiftId]) {
                modernShiftsById[timbratura.shiftId] = [];
            }
            modernShiftsById[timbratura.shiftId].push(timbratura);
        }
    });

    // Reconcile orphan exits with open entries on the same calendar day:
    const orphanExitShiftIds = Object.keys(modernShiftsById).filter(id => {
        const evs = modernShiftsById[id];
        return !evs.some(e => e.type === 'entrata') && evs.some(e => e.type === 'uscita');
    });

    for (const exitShiftId of orphanExitShiftIds) {
        const exitEvs = modernShiftsById[exitShiftId];
        const exitEvent = exitEvs.find(e => e.type === 'uscita')!;
        const exitDay = format(exitEvent.timestamp.toDate(), 'yyyy-MM-dd');

        const matchingEntryShiftId = Object.keys(modernShiftsById).find(id => {
            if (id === exitShiftId) return false;
            const evs = modernShiftsById[id];
            const hasEntrata = evs.some(e => e.type === 'entrata');
            const hasUscita = evs.some(e => e.type === 'uscita');
            if (!hasEntrata || hasUscita) return false;
            const entryEvent = evs.find(e => e.type === 'entrata')!;
            return format(entryEvent.timestamp.toDate(), 'yyyy-MM-dd') === exitDay;
        });

        if (matchingEntryShiftId) {
            modernShiftsById[matchingEntryShiftId].push(...exitEvs);
            delete modernShiftsById[exitShiftId];
        }
    }

    // Also reconcile any unassigned/legacy exits with an open modern shift on the same day
    const remainingLegacyEvents: Timbratura[] = [];
    for (const legEvent of legacyEvents) {
        if (legEvent.type === 'uscita') {
            const legDay = format(legEvent.timestamp.toDate(), 'yyyy-MM-dd');
            const matchingEntryShiftId = Object.keys(modernShiftsById).find(id => {
                const evs = modernShiftsById[id];
                const hasEntrata = evs.some(e => e.type === 'entrata');
                const hasUscita = evs.some(e => e.type === 'uscita');
                if (!hasEntrata || hasUscita) return false;
                const entryEvent = evs.find(e => e.type === 'entrata')!;
                return format(entryEvent.timestamp.toDate(), 'yyyy-MM-dd') === legDay;
            });
            if (matchingEntryShiftId) {
                modernShiftsById[matchingEntryShiftId].push(legEvent);
                continue;
            }
        }
        remainingLegacyEvents.push(legEvent);
    }

    Object.values(modernShiftsById).forEach(events => {
        const entrataEvent = events.find(e => e.type === 'entrata');
        if (entrataEvent) {
             const effectiveDate = entrataEvent.makeupOfDay
                ? parse(entrataEvent.makeupOfDay, 'yyyy-MM-dd', new Date())
                : entrataEvent.timestamp.toDate();
            shiftsToProcess.push({ events, date: effectiveDate });
        }
    });

    // Process legacy events by day
    const legacyShiftsByDay: { [date: string]: Timbratura[] } = {};
    remainingLegacyEvents.forEach(event => {
        const dayString = format(event.timestamp.toDate(), 'yyyy-MM-dd');
        if (!legacyShiftsByDay[dayString]) {
            legacyShiftsByDay[dayString] = [];
        }
        legacyShiftsByDay[dayString].push(event);
    });

    Object.values(legacyShiftsByDay).forEach(events => {
        const entrataEvent = events.find(e => e.type === 'entrata');
         if (entrataEvent) {
            const effectiveDate = entrataEvent.makeupOfDay
                ? parse(entrataEvent.makeupOfDay, 'yyyy-MM-dd', new Date())
                : entrataEvent.timestamp.toDate();
            shiftsToProcess.push({ events, date: effectiveDate });
        }
    });
    
    const makeupTargets: { [key: string]: string[] } = {};
    shiftsToProcess.forEach(({ events }) => {
        const entrataEvent = events.find(e => e.type === 'entrata');
        if (entrataEvent && entrataEvent.makeupOfDay) {
            const physicalDate = entrataEvent.timestamp.toDate();
            const physicalDateISO = startOfDay(physicalDate).toISOString();
            const effectiveDate = parse(entrataEvent.makeupOfDay, 'yyyy-MM-dd', new Date());

            if (!makeupTargets[physicalDateISO]) {
                makeupTargets[physicalDateISO] = [];
            }
            const makeupNote = format(effectiveDate, 'dd MMM', { locale: it });
            if (!makeupTargets[physicalDateISO].includes(makeupNote)) {
                makeupTargets[physicalDateISO].push(makeupNote);
            }
        }
    });


    shiftsToProcess.forEach(({ events, date }) => {
        if (!isWithinInterval(date, monthInterval)) {
            return;
        }

        const effectiveDateISO = startOfDay(date).toISOString();
        const detail = detailsMap.get(effectiveDateISO);
        if (!detail) return;

        const dailySchedule = getScheduleForDate(operator, date);
        
        const isShiftComplete = events.some(e => e.type === 'uscita');
        const physicalDate = events.find(e => e.type === 'entrata')!.timestamp.toDate();
        const isTodayAndInProgress = isSameDay(physicalDate, today) && !isShiftComplete;

        if (isTodayAndInProgress) {
            detail.status = 'in_corso';
        } else {
            detail.status = 'lavorato';
        }
        
        const hoursResult = calculateHours({ date, events }, dailySchedule, events.find(e=>e.type==='entrata')?.ignoreContractualStart, operator);

        if (!detail.shift) {
            detail.shift = {
                events: [], allShifts: [], contractualHours: dailySchedule?.totalHours || 0,
                ordinaryHours: 0, overtimeHours: 0, permissionHours: 0, recuperoHours: 0,
            };
        } else if (dailySchedule?.totalHours && !detail.shift.contractualHours) {
            detail.shift.contractualHours = dailySchedule.totalHours;
        }
        
        detail.shift.events.push(...events);
        detail.shift.allShifts = detail.shift.allShifts || [];
        detail.shift.allShifts.push({
            events,
            calculationStart: hoursResult.calculationStart || undefined,
            calculationEnd: hoursResult.calculationEnd || undefined
        });

        const entrataEvent = events.find(e => e.type === 'entrata');
        if (entrataEvent && (entrataEvent.approvedOrdinaryHours !== undefined || entrataEvent.approvedOvertimeHours !== undefined)) {
            detail.shift.ordinaryHours += (entrataEvent.approvedOrdinaryHours || 0);
            detail.shift.overtimeHours += (entrataEvent.approvedOvertimeHours || 0);
        } else {
            detail.shift.ordinaryHours += hoursResult.ordinary;
            detail.shift.overtimeHours += hoursResult.overtime;
        }
        
        if (events.find(e => e.type === 'entrata')?.makeupOfDay) {
            detail.makeupPerformedFor = format(physicalDate, 'dd MMM', { locale: it });
            const physicalDateISO = startOfDay(physicalDate).toISOString();
            const physicalDayDetail = detailsMap.get(physicalDateISO);
            if (physicalDayDetail) {
                physicalDayDetail.makeupActivityFor = physicalDayDetail.makeupActivityFor || [];
                const makeupLabel = format(date, 'dd MMM', { locale: it });
                if (!physicalDayDetail.makeupActivityFor.includes(makeupLabel)) {
                    physicalDayDetail.makeupActivityFor.push(makeupLabel);
                }
                const makeupShiftHours = (entrataEvent?.approvedOrdinaryHours !== undefined)
                    ? (entrataEvent.approvedOrdinaryHours || 0)
                    : hoursResult.ordinary;
                physicalDayDetail.makeupPerformedHours = (physicalDayDetail.makeupPerformedHours || 0) + makeupShiftHours;
            }
        }
    });

    data.straordinari?.forEach(straordinario => {
        const day = straordinario.date.toDate();
        if (!isWithinInterval(day, monthInterval)) return;
        
        const dayISO = startOfDay(day).toISOString();
        const detail = detailsMap.get(dayISO);
        if (!detail) return;
        
        if (straordinario.status === 'approvato') {
            detail.status = 'lavorato';
            const overtimeHours = straordinario.approvedHours ?? calculatePureOvertime(straordinario, operator);

            if (!detail.shift) {
                detail.shift = { events: [], contractualHours: 0, ordinaryHours: 0, overtimeHours: 0, permissionHours: 0, recuperoHours: 0 };
            }
            detail.shift.overtimeHours += overtimeHours;
            detail.shift.events.push(...(straordinario.events as unknown as Timbratura[]));
            detail.shift.allShifts = detail.shift.allShifts || [];
            detail.shift.allShifts.push({
                events: straordinario.events as unknown as Timbratura[],
                ...(straordinario.manualReferenceStart ? {
                    calculationStart: (() => {
                        const [h, m] = straordinario.manualReferenceStart.split(':').map(Number);
                        return set(day, { hours: h, minutes: m, seconds: 0, milliseconds: 0 });
                    })()
                } : {}),
                ...(straordinario.manualReferenceEnd ? {
                    calculationEnd: (() => {
                        const [h, m] = straordinario.manualReferenceEnd.split(':').map(Number);
                        return set(day, { hours: h, minutes: m, seconds: 0, milliseconds: 0 });
                    })()
                } : {}),
            });
        }
    });

    detailsMap.forEach(detail => {
        const detailSchedule = getScheduleForDate(operator, detail.date);

        const leaveRequest = data.requests.find(r => {
            if (r.type !== 'ferie' && r.type !== 'malattia') return false;
            const s = toSafeDate(r.startDate);
            const e = toSafeDate(r.endDate) || s;
            if (!s || !e) return false;
            return isWithinInterval(detail.date, { start: startOfDay(s), end: dateFnsEndOfDay(e) });
        });
        if (leaveRequest) {
            detail.status = leaveRequest.type as 'ferie' | 'malattia';
            detail.request = leaveRequest;
            detail.shift = null;
        }

        const assenzaRequest = data.requests.find(r => {
            if (r.type !== 'assenza' || r.status !== 'approvato' || r.deductFromOvertime) return false;
            const s = toSafeDate(r.startDate);
            const e = toSafeDate(r.endDate) || s;
            if (!s || !e) return false;
            return isWithinInterval(detail.date, { start: startOfDay(s), end: dateFnsEndOfDay(e) });
        });
        if (assenzaRequest && !detail.shift) {
            detail.status = 'mancata_timbratura';
            detail.request = assenzaRequest;
            detail.shift = null;
        }

        const dayReqs = data.requests.filter(r => {
            if (r.status !== 'approvato') return false;
            const isMatch = r.type === 'permesso' || r.type === 'recupero_straordinari' || (r.type === 'assenza' && r.deductFromOvertime === true);
            if (!isMatch) return false;
            const s = toSafeDate(r.startDate || (r as any).date);
            return s ? isSameDay(s, detail.date) : false;
        });
        const effectivePermissionHours = dayReqs.filter(r => r.type === 'permesso' && !r.deductFromOvertime).reduce((max, r) => Math.max(max, r.hours || 0), 0);
        const deductPermissi = data.requests.filter(r => {
            if (r.status !== 'approvato') return false;
            const isDeduct = r.type === 'recupero_straordinari' || ((r.type === 'permesso' || r.type === 'assenza') && r.deductFromOvertime === true);
            if (!isDeduct) return false;
            const s = toSafeDate(r.startDate || (r as any).date);
            return s ? isSameDay(s, detail.date) : false;
        });
        const deductHours = deductPermissi.reduce((sum, r) => sum + (r.hours || 0), 0);

        if (deductHours > 0) {
            if (!detail.shift) {
                detail.status = 'recupero_effettuato';
                detail.shift = {
                    events: [],
                    allShifts: [],
                    contractualHours: detailSchedule?.totalHours || deductHours,
                    ordinaryHours: deductHours,
                    overtimeHours: 0,
                    permissionHours: effectivePermissionHours,
                    recuperoHours: deductHours,
                };
            } else {
                detail.shift.permissionHours = effectivePermissionHours;
                detail.shift.recuperoHours = deductHours;
                detail.shift.ordinaryHours += deductHours;
            }
        } else if (detail.shift) {
            detail.shift.permissionHours = effectivePermissionHours;
            detail.shift.recuperoHours = 0;
        }

        const dailyNote = data.dailyNotes?.find(n => n.date === format(detail.date, 'yyyy-MM-dd'));
        if (dailyNote) {
            detail.note = { ...dailyNote };
        }

        if (!detail.request) {
            const otherReq = data.requests.find(r => {
                if (r.status !== 'approvato') return false;
                if (r.type !== 'permesso' && r.type !== 'recupero_straordinari' && r.type !== 'festivita' && r.type !== 'assenza') return false;
                const s = toSafeDate(r.startDate || (r as any).date);
                const e = toSafeDate(r.endDate) || s;
                if (!s || !e) return false;
                return isWithinInterval(detail.date, { start: startOfDay(s), end: dateFnsEndOfDay(e) });
            });
            if (otherReq) {
                detail.request = otherReq;
            }
        }

        const isConfirmedShift = detail.shift && (detail.shift.events.length === 0 || detail.shift.events.every(e => e.status === 'confermata'));
        if (deductHours > 0 && isConfirmedShift) {
            const noteText = `${deductHours} ${deductHours === 1 ? 'ora ordinaria recuperata' : 'ore ordinarie recuperate'} dagli straordinari`;
            if (!detail.note) {
                detail.note = {
                    date: format(detail.date, 'yyyy-MM-dd'),
                    publicNote: noteText,
                    showOnMonthlyReport: true,
                    showOnEOMReport: true
                };
            } else if (!detail.note.publicNote?.includes('straordinari')) {
                detail.note.publicNote = detail.note.publicNote ? `${detail.note.publicNote} (${noteText})` : noteText;
            }
        }

        if (detail.status === 'vuoto') {
            const isBeforeEmployment = effectiveEmploymentStartDate && startOfDay(detail.date) < startOfDay(effectiveEmploymentStartDate);

            const dayName = dayIndexToName[getDay(detail.date)];
            const isWorkDay = (operator.workSchedule[dayName]?.totalHours || 0) > 0;
            const isHoliday = isPublicHoliday(detail.date);
            const isMonteOre = operator?.scheduleType === 'monthly' || operator?.scheduleType === 'weekly';
            
            const makeupNote = makeupTargets[startOfDay(detail.date).toISOString()];
            
            if (isBeforeEmployment) {
                detail.status = 'vuoto';
            } else if (makeupNote && makeupNote.length > 0) {
                detail.makeupActivityFor = makeupNote;
                detail.status = 'riposo';
            } else if (isHoliday) {
                detail.status = 'festa';
            } else if (isMonteOre) {
                // For monte ore (weekly or monthly), unworked days are NEVER marked as absence/mancata timbratura
                detail.status = 'riposo';
            } else if (isWorkDay && detail.date < today) {
                detail.status = 'mancata_timbratura';
            } else if (!isWorkDay && detail.date <= today) {
                detail.status = 'riposo';
            }
        }

        // Apply manual overrides from Foglio Presenze (Viceversa Sync)
        const opId = operator.id;
        const day = format(detail.date, 'd');
        const manualStatus = data.overrides?.[`${opId}-O-${day}`];
        if (manualStatus) {
            if (manualStatus === 'P') detail.status = 'lavorato';
            else if (manualStatus === 'A') detail.status = 'mancata_timbratura';
            else if (manualStatus === 'M') detail.status = 'malattia';
            else if (manualStatus === 'F') detail.status = 'ferie';
            else if (manualStatus === 'FG') detail.status = 'festa';
            else if (manualStatus === '/') detail.status = 'riposo';
        }
    });
    
    const dailyDetails = Array.from(detailsMap.values()).filter(d => {
        // Only include days up to today. Future days should not appear in any report/calculation.
        return d.date <= today;
    });


    let totalOrdinaryHours = 0;
    let totalOvertimeHours = 0;
    let totalFerieCost = 0;
    let totalPermessoCost = 0;
    let totalMalattiaCost = 0;
    let ordinaryWorkedDays = 0;
    let absenceDays = 0;
    let ferieDays = 0;
    let ferieHours = 0;
    let malattiaDays = 0;
    let festiveHours = 0;
    let expectedMonthlyHours = 0;

    dailyDetails.forEach(detail => {
        if (!isWithinInterval(detail.date, monthInterval)) return;
        
        // A shift is considered approved/confirmed only if all its events are 'confermata' or overridden manually by admin, or if it is an approved recovery
        const opId = operator.id;
        const day = format(detail.date, 'd');
        const manualStatus = data.overrides?.[`${opId}-O-${day}`];
        const isRecoveryDay = detail.status === 'recupero_effettuato' || (detail.shift && (detail.shift.recuperoHours || 0) > 0);
        const isApprovedShift = (detail.shift && detail.shift.events.length > 0 && detail.shift.events.every(e => e.status === 'confermata')) || 
            isRecoveryDay || 
            manualStatus === 'P';

        const isWorkedOrRecovered = detail.status === 'lavorato' || 
            detail.status === 'in_corso' || 
            isRecoveryDay;

        if (isWorkedOrRecovered && isApprovedShift) {
            const dayName = dayIndexToName[getDay(detail.date)];
            const isContractualDay = (operator.workSchedule[dayName]?.totalHours || 0) > 0;
            const isHoliday = isPublicHoliday(detail.date);

            if (isContractualDay && !isHoliday) {
                ordinaryWorkedDays++;
            }

            if (detail.shift) {
                totalOrdinaryHours += detail.shift.ordinaryHours;
                totalOvertimeHours += detail.shift.overtimeHours;
                if (isSunday(detail.date) || isHoliday) {
                    festiveHours += detail.shift.ordinaryHours + detail.shift.overtimeHours;
                }
            }
        }
        switch (detail.status) {
            case 'ferie':
                ferieDays++;
                const dayNameFerie = dayIndexToName[getDay(detail.date)];
                ferieHours += operator.workSchedule[dayNameFerie]?.totalHours || 8;
                break;
            case 'malattia':
                malattiaDays++;
                break;
            case 'mancata_timbratura':
                absenceDays++;
                break;
        }

        // Calculate expected hours for the month
        if (operator.scheduleType === 'monthly' && operator.monthlyContractualHours) {
            expectedMonthlyHours = operator.monthlyContractualHours;
        } else if (operator.scheduleType === 'weekly' && operator.weeklyContractualHours) {
            expectedMonthlyHours = Math.round((operator.weeklyContractualHours / 7) * allDaysOfMonth.length);
        } else {
            const dayName = dayIndexToName[getDay(detail.date)];
            expectedMonthlyHours += operator.workSchedule[dayName]?.totalHours || 0;
        }
    });
    
    let hasFerieRequestWithCosts = false;
    let hasMalattiaRequestWithCosts = false;
    let hasPermessoRequestWithCosts = false;

    totalFerieCost = 0; totalMalattiaCost = 0; totalPermessoCost = 0;
    data.requests.forEach(req => {
        if (req.status !== 'approvato' || !req.dailyCosts) return;

        if (req.type === 'ferie') hasFerieRequestWithCosts = true;
        else if (req.type === 'malattia') hasMalattiaRequestWithCosts = true;
        else if (req.type === 'permesso') hasPermessoRequestWithCosts = true;

        for (const dateStr in req.dailyCosts) {
            const cost = req.dailyCosts[dateStr];
            if (isWithinInterval(parse(dateStr, 'yyyy-MM-dd', new Date()), monthInterval)) {
                if (req.type === 'ferie') totalFerieCost += cost;
                else if (req.type === 'malattia') totalMalattiaCost += cost;
                else if (req.type === 'permesso') totalPermessoCost += cost;
            }
        }
    });

    let totalFestivitaCost = 0;
    data.requests.forEach(req => {
        if (req.status !== 'approvato' || req.type !== 'festivita') return;
        if (req.isPaid === false) return;
        const reqDate = toSafeDate(req.startDate);
        if (!reqDate || !isWithinInterval(reqDate, monthInterval)) return;
        const dateStr = format(reqDate, 'yyyy-MM-dd');
        if (req.amount !== undefined && req.amount !== null) {
            totalFestivitaCost += Number(req.amount) || 0;
        } else if (req.dailyCosts && req.dailyCosts[dateStr] !== undefined) {
            totalFestivitaCost += Number(req.dailyCosts[dateStr]) || 0;
        } else {
            const h = req.hours !== undefined ? Number(req.hours) : 1;
            totalFestivitaCost += h * (operator.hourlyRate || 0);
        }
    });

    const totalPermessoHours = data.requests
        .filter(r => {
            if (r.status !== 'approvato' || r.type !== 'permesso') return false;
            const s = toSafeDate(r.startDate);
            return s ? isWithinInterval(s, monthInterval) : false;
        })
        .reduce((sum, r) => sum + (r.hours || 0), 0);
    
    let totalRecuperoStraordinariHours = 0;
    const recuperoRequestsByDay = new Map<string, number>();

    data.requests.forEach(r => {
        if (r.status !== 'approvato') return;
        const reqDate = toSafeDate(r.startDate);
        if (!reqDate || !isWithinInterval(reqDate, monthInterval)) return;

        const isRecupero = r.type === 'recupero_straordinari' || ((r.type === 'permesso' || r.type === 'assenza') && r.deductFromOvertime === true);
        if (!isRecupero) return;

        const dayISO = startOfDay(reqDate).toISOString();
        const dayDetail = detailsMap.get(dayISO);

        const opId = operator.id;
        const day = format(reqDate, 'd');
        const manualStatus = data.overrides?.[`${opId}-O-${day}`];
        const isApprovedShift = (dayDetail?.shift && dayDetail.shift.events.length > 0 && 
            (dayDetail.shift.events.every(e => e.status === 'confermata') || manualStatus === 'P')) ||
            dayDetail?.status === 'recupero_effettuato' ||
            r.type === 'recupero_straordinari' ||
            r.deductFromOvertime === true;

        // Overtime deduction applies
        if (isApprovedShift) {
            const current = recuperoRequestsByDay.get(dayISO) || 0;
            recuperoRequestsByDay.set(dayISO, Math.max(current, r.hours || 0));
        }
    });

    recuperoRequestsByDay.forEach(hours => {
        totalRecuperoStraordinariHours += hours;
    });

    // Adjust total overtime hours by the recovered hours
    // (totalOrdinaryHours already includes recovered hours calculated at the daily detail level)
    totalOvertimeHours -= totalRecuperoStraordinariHours;
    if (totalOvertimeHours < 0) {
        totalOvertimeHours = 0;
    }
    
    if (operator.scheduleType === 'monthly' && operator.monthlyContractualHours) {
        let explicitApprovedOrd = 0;
        let explicitApprovedOvt = 0;
        let otherWorked = 0;

        dailyDetails.forEach(d => {
            if (!isWithinInterval(d.date, monthInterval)) return;
            const opId = operator.id;
            const day = format(d.date, 'd');
            const manualStatus = data.overrides?.[`${opId}-O-${day}`];
            const isRecoveryDay = d.status === 'recupero_effettuato' || (d.shift && (d.shift.recuperoHours || 0) > 0);
            const isApprovedShift = (d.shift && d.shift.events.length > 0 && d.shift.events.every(e => e.status === 'confermata')) || isRecoveryDay || manualStatus === 'P';
            if ((d.status === 'lavorato' || d.status === 'in_corso' || isRecoveryDay) && isApprovedShift && d.shift) {
                const clockIn = d.shift.events.find(e => e.type === 'entrata');
                const isExplicitlyApproved = clockIn?.status === 'confermata' && typeof clockIn.approvedOrdinaryHours === 'number';
                if (isExplicitlyApproved || d.shift.events.every(e => e.status === 'confermata') || isRecoveryDay) {
                    explicitApprovedOrd += d.shift.ordinaryHours || 0;
                    explicitApprovedOvt += d.shift.overtimeHours || 0;
                } else {
                    otherWorked += (d.shift.ordinaryHours || 0) + (d.shift.overtimeHours || 0);
                }
            }
        });

        const target = operator.monthlyContractualHours;
        const remainingTarget = Math.max(0, target - explicitApprovedOrd);
        const otherOrd = Math.min(otherWorked, remainingTarget);
        const otherOvt = Math.max(0, otherWorked - remainingTarget);

        totalOrdinaryHours = explicitApprovedOrd + otherOrd;
        totalOvertimeHours = explicitApprovedOvt + otherOvt;
    } else if (operator.scheduleType === 'weekly' && operator.weeklyContractualHours) {
        // Group worked hours by week (Monday - Sunday) within the month
        const weeklyMap: { [weekKey: string]: { explicitOrd: number; explicitOvt: number; otherWorked: number } } = {};
        dailyDetails.forEach(d => {
            if (!isWithinInterval(d.date, monthInterval)) return;
            const opId = operator.id;
            const day = format(d.date, 'd');
            const manualStatus = data.overrides?.[`${opId}-O-${day}`];
            const isRecoveryDay = d.status === 'recupero_effettuato' || (d.shift && (d.shift.recuperoHours || 0) > 0);
            const isApprovedShift = (d.shift && d.shift.events.length > 0 && d.shift.events.every(e => e.status === 'confermata')) || isRecoveryDay || manualStatus === 'P';
            if ((d.status === 'lavorato' || d.status === 'in_corso' || isRecoveryDay) && isApprovedShift && d.shift) {
                const weekKey = format(startOfWeek(d.date, { weekStartsOn: 1 }), 'yyyy-MM-dd');
                if (!weeklyMap[weekKey]) {
                    weeklyMap[weekKey] = { explicitOrd: 0, explicitOvt: 0, otherWorked: 0 };
                }
                const clockIn = d.shift.events.find(e => e.type === 'entrata');
                const isExplicitlyApproved = clockIn?.status === 'confermata' && typeof clockIn.approvedOrdinaryHours === 'number';
                if (isExplicitlyApproved || d.shift.events.every(e => e.status === 'confermata') || isRecoveryDay) {
                    weeklyMap[weekKey].explicitOrd += d.shift.ordinaryHours || 0;
                    weeklyMap[weekKey].explicitOvt += d.shift.overtimeHours || 0;
                } else {
                    weeklyMap[weekKey].otherWorked += (d.shift.ordinaryHours || 0) + (d.shift.overtimeHours || 0);
                }
            }
        });

        let newTotalOrd = 0;
        let newTotalOvt = 0;
        const target = operator.weeklyContractualHours;

        Object.values(weeklyMap).forEach(w => {
            const remainingTarget = Math.max(0, target - w.explicitOrd);
            const otherOrd = Math.min(w.otherWorked, remainingTarget);
            const otherOvt = Math.max(0, w.otherWorked - remainingTarget);

            newTotalOrd += w.explicitOrd + otherOrd;
            newTotalOvt += w.explicitOvt + otherOvt;
        });

        totalOrdinaryHours = newTotalOrd;
        totalOvertimeHours = newTotalOvt;
    }

    const totalAbsenceHours = (ferieHours || 0) + (malattiaDays ? malattiaDays * 8 : 0) + Math.max(0, (totalPermessoHours || 0) - totalRecuperoStraordinariHours);
    const netExpectedHours = Math.max(0, expectedMonthlyHours - totalAbsenceHours);

    const monthlySummary: MonthlySummary = {
        ordinaryWorkedDays, absenceDays, ordinaryHours: totalOrdinaryHours,
        overtimeHours: totalOvertimeHours, ferieCost: totalFerieCost,
        permessoCost: totalPermessoCost, ferieDays, ferieHours,
        permessoHours: totalPermessoHours, malattiaDays, malattiaCost: totalMalattiaCost,
        festiveHours,
        festivitaCost: totalFestivitaCost,
        estimatedTotalCost: 0, // Will calculate below
        expectedMonthlyHours,
        netExpectedHours,
        recuperoStraordinariHours: totalRecuperoStraordinariHours,
        isPermessoDeductedFromOvertime: totalRecuperoStraordinariHours > 0
    };

    // Apply summary overrides from Foglio Presenze or Manual Rettifiche (Viceversa Sync)
    const opId = operator.id;
    if (data.overrides) {
        // Map Foglio Presenze Sum Columns to Summary Fields
        // Index 2: Per ferie (Hours), Index 9: Retribuiti (Ferie Days), Index 5: Carenza (Malattia Days)
        if (data.overrides[`${opId}-S-sum-9`] !== undefined) {
            const val = parseFloat(data.overrides[`${opId}-S-sum-9`]);
            if (!isNaN(val)) monthlySummary.ferieDays = val;
        }
        if (data.overrides[`${opId}-S-sum-2`] !== undefined) {
            const val = parseFloat(data.overrides[`${opId}-S-sum-2`]);
            if (!isNaN(val)) monthlySummary.ferieHours = val;
        }
        if (data.overrides[`${opId}-S-sum-5`] !== undefined) {
            const val = parseFloat(data.overrides[`${opId}-S-sum-5`]);
            if (!isNaN(val)) monthlySummary.malattiaDays = val;
        }
        if (data.overrides[`${opId}-S-sum-1`] !== undefined) {
            const val = parseFloat(data.overrides[`${opId}-S-sum-1`]);
            if (!isNaN(val)) monthlySummary.permessoHours = val;
        }
        // Direct property overrides from Situazione Attuale
        if (data.overrides[`${opId}-ferieDays`] !== undefined) monthlySummary.ferieDays = data.overrides[`${opId}-ferieDays`];
        if (data.overrides[`${opId}-malattiaDays`] !== undefined) monthlySummary.malattiaDays = data.overrides[`${opId}-malattiaDays`];
        if (data.overrides[`${opId}-permessoHours`] !== undefined) monthlySummary.permessoHours = data.overrides[`${opId}-permessoHours`];
        if (data.overrides[`${opId}-totalDueOverride`] !== undefined) monthlySummary.totalDueOverride = data.overrides[`${opId}-totalDueOverride`];
    }

    // Calculate estimated cost
    let rate = operator.hourlyRate || 0;
    if (operator.salaryType === 'fixed' && !operator.hourlyRate && operator.fixedSalary) {
        const monthlyHours = operator.monthlyContractualHours || (operator.weeklyContractualHours ? (operator.weeklyContractualHours / 7) * allDaysOfMonth.length : expectedMonthlyHours) || 160; 
        rate = operator.fixedSalary / monthlyHours;
    }
    const overtimeRate = operator.overtimeRate || (rate * 1.2); // Default 20% increase if not specified

    // Compute fallback costs for ferie, permessi, and malattia ONLY if no explicit dailyCosts request exists
    let calculatedFerieCost = monthlySummary.ferieCost || 0;
    if (!hasFerieRequestWithCosts && calculatedFerieCost === 0 && (monthlySummary.ferieHours > 0 || monthlySummary.ferieDays > 0)) {
        const h = monthlySummary.ferieHours || (monthlySummary.ferieDays * 8);
        calculatedFerieCost = h * rate;
        monthlySummary.ferieCost = calculatedFerieCost;
    }

    let calculatedPermessoCost = monthlySummary.permessoCost || 0;
    if (!hasPermessoRequestWithCosts && calculatedPermessoCost === 0 && monthlySummary.permessoHours > 0) {
        calculatedPermessoCost = monthlySummary.permessoHours * rate;
        monthlySummary.permessoCost = calculatedPermessoCost;
    }

    let calculatedMalattiaCost = monthlySummary.malattiaCost || 0;
    if (!hasMalattiaRequestWithCosts && calculatedMalattiaCost === 0 && monthlySummary.malattiaDays > 0 && operator.sickLeaveRate) {
        calculatedMalattiaCost = monthlySummary.malattiaDays * 8 * operator.sickLeaveRate;
        monthlySummary.malattiaCost = calculatedMalattiaCost;
    }

    if (operator.salaryType === 'fixed' && operator.fixedSalary) {
        monthlySummary.estimatedTotalCost = operator.fixedSalary + (totalOvertimeHours * overtimeRate) + calculatedFerieCost + calculatedPermessoCost + calculatedMalattiaCost + totalFestivitaCost;
    } else {
        monthlySummary.estimatedTotalCost = (totalOrdinaryHours * rate) + (totalOvertimeHours * overtimeRate) + calculatedFerieCost + calculatedPermessoCost + calculatedMalattiaCost + totalFestivitaCost;
    }

    // Calcolo e detrazione anticipi sullo stipendio del mese
    const anticipiRequests = data.requests.filter(r => {
        if (r.status !== 'approvato' || r.type !== 'anticipo') return false;
        let reqDate: Date | null = null;
        if (r.startDate?.toDate && typeof r.startDate.toDate === 'function') {
            reqDate = r.startDate.toDate();
        } else if (r.startDate instanceof Date) {
            reqDate = r.startDate;
        } else if (r.startDate && typeof (r.startDate as any).seconds === 'number') {
            reqDate = new Date((r.startDate as any).seconds * 1000);
        } else if (typeof r.startDate === 'string') {
            const d = new Date(r.startDate);
            if (!isNaN(d.getTime())) reqDate = d;
        } else if (r.dailyCosts && typeof r.dailyCosts === 'object') {
            const keys = Object.keys(r.dailyCosts);
            if (keys.length > 0) {
                const d = parse(keys[0], 'yyyy-MM-dd', new Date());
                if (!isNaN(d.getTime())) reqDate = d;
            }
        }
        return reqDate ? isWithinInterval(reqDate, monthInterval) : false;
    });

    const anticipiAmount = anticipiRequests.reduce((sum, r) => {
        const amt = Number((r as any).amount);
        if (!isNaN(amt) && amt > 0) return sum + amt;
        if (r.dailyCosts && typeof r.dailyCosts === 'object') {
            const costValues = Object.values(r.dailyCosts) as number[];
            const costSum = costValues.reduce((s, c) => s + (Number(c) || 0), 0);
            if (costSum > 0) return sum + costSum;
        }
        return sum;
    }, 0);

    monthlySummary.anticipiAmount = anticipiAmount;
    monthlySummary.estimatedTotalCost = Math.max(0, monthlySummary.estimatedTotalCost - anticipiAmount);

    return {
        monthlySummary,
        dailyDetails: dailyDetails.sort((a, b) => a.date.getTime() - b.date.getTime()),
    };
};