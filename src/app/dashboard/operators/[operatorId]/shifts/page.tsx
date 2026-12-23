

'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect, useMemo } from 'react';
import { useFirestore } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { doc, getDoc, collection, query, where, Timestamp, onSnapshot, orderBy, updateDoc, runTransaction, deleteDoc, writeBatch, addDoc, serverTimestamp, getDocs, setDoc } from 'firebase/firestore';
import { Loader2, User, CheckCircle, CheckCircle2, XCircle, MapPin, Trash2, Eye, Pencil, AlertCircle, Circle, Clock, Briefcase, Plus, PlusCircle, Calendar as CalendarIcon, ChevronLeft, ChevronRight, Unlock, Coffee, MinusCircle, Info, FileText, Wand2, Download, Printer, RefreshCw, Archive, Share2, Wallet, Banknote, Plane, UserCheck, Stethoscope, AlertTriangle, Euro, Bell, BellRing } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ResponsiveDialog, ResponsiveDialogContent, ResponsiveDialogDescription, ResponsiveDialogHeader, ResponsiveDialogTitle, ResponsiveDialogFooter, ResponsiveDialogClose } from '@/components/ui/responsive-dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { format, set, getDay as getDayFns, isSameDay, isBefore, addDays, subDays, startOfDay, endOfDay, parse, addMonths, subMonths, startOfMonth, endOfMonth, isSunday, eachDayOfInterval, formatISO, getDay, isWithinInterval } from 'date-fns';
import { it } from 'date-fns/locale';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/utils';
import { Separator } from '@/components/ui/separator';
import { Calendar } from '@/components/ui/calendar';
import { Checkbox } from '@/components/ui/checkbox';
import { isPublicHoliday, getHolidayName, getHolidaysInInterval } from '@/lib/holidays';
import { roundOrdinaryHours, roundOvertimeHours, calculateShiftDetails, calculateHours, calculatePureOvertime, processMonthlyData, getScheduleForDate, type DailyDetail, type MonthlySummary, parseEmploymentStartDate } from '@/lib/calculations';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { generateDetailedOperatorPdf } from '@/lib/pdf-utility';
import { Switch } from '@/components/ui/switch';
import { FirestorePermissionError, errorEmitter } from '@/firebase';
import { RequestForm } from '@/components/request-form';
import { sendNotificationToOperator, getNotificationSettings, DEFAULT_NOTIFICATION_SETTINGS, applyTemplate, formatHoursLabel, parseHoursInput, type NotificationSettings } from '@/lib/notification-service';
import { syncMonthlyLeaveAccrual, adjustOperatorLeaveBalance, computeRequestLeaveUsage, roundLeaveValue, getCurrentYearMonth, formatFerieHoursWithDays } from '@/lib/leave-balance';


type DayOfWeek = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';
const dayIndexToName: DayOfWeek[] = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const weekDayLabels: Record<DayOfWeek, string> = { monday: 'Lunedì', tuesday: 'Martedì', wednesday: 'Mercoledì', thursday: 'Giovedì', friday: 'Venerdì', saturday: 'Sabato', sunday: 'Domenica' };

type DailyNote = {
    note: string;
    date: string;
}

type DailySchedule = {
    totalHours?: number;
    startTime?: string; // "HH:mm"
    endTime?: string;
    breakMinutes?: number;
};

type WorkSchedule = {
    [key in DayOfWeek]?: DailySchedule;
};

type Operator = {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    workSchedule: WorkSchedule;
    entryTolerance?: number;
    ordinaryHalfHourTrigger?: number;
    ordinaryHourTrigger?: number;
    scheduleType?: 'daily' | 'weekly' | 'monthly';
    weeklyContractualHours?: number;
    monthlyContractualHours?: number;
    overtimeHalfHourTrigger?: number;
    overtimeHourTrigger?: number;
    hourlyRate?: number;
    overtimeRate?: number;
    salaryType?: 'fixed' | 'hourly';
    fixedSalary?: number;
    sickLeaveRate?: number;
    employmentStartDate?: Timestamp;
};

type Timbratura = {
    id: string;
    userId: string;
    type: 'entrata' | 'pausa' | 'fine_pausa' | 'uscita';
    timestamp: Timestamp;
    status: 'sospesa' | 'confermata' | 'rifiutata';
    latitude?: number;
    longitude?: number;
    isOvertime?: boolean;
    isAuto?: boolean;
    shiftId?: string;
    ignoreContractualStart?: boolean;
    makeupOfDay?: string; // ISO date string 'YYYY-MM-DD'
    approvedOrdinaryHours?: number;
    approvedOvertimeHours?: number;
    approvedLeaveHours?: number;
    createLeaveRequest?: boolean;
    viewedByOperator: boolean;
    suggestedTime?: string;
    originalTime?: string | null;
    rectificationStatus?: 'in_approvazione' | 'approvata' | 'rifiutata' | null;
    wasApprovedOnce?: boolean;
    isRectified?: boolean;
    customReferenceStart?: string | null;
    manualReferenceStart?: string | null;
    manualReferenceEnd?: string | null;
};

type Shift = {
    id: string; // Composite ID based on events
    date: Date;
    events: Timbratura[];
    status: 'in_sospeso' | 'in_corso' | 'confermato' | 'rifiutato';
    workDuration: number; // total work minutes
    breakDuration: number; // total break minutes
    isOnLeaveDay?: boolean; // Flag for shifts on leave days
    isOvertime: boolean;
    ignoreContractualStart?: boolean;
    makeupOfDay?: string; // ISO date string 'YYYY-MM-DD'
    wasApprovedOnce?: boolean;
    isReapproval?: boolean;
    manualReferenceStart?: string | null;
    manualReferenceEnd?: string | null;
};

type StraordinarioEvent = {
    type: 'entrata' | 'pausa' | 'fine_pausa' | 'uscita';
    timestamp: Timestamp;
    latitude?: number;
    longitude?: number;
    isAuto?: boolean;
    originalTime?: string | null;
    suggestedTime?: string | null;
    rectificationStatus?: string | null;
    isRectified?: boolean;
    manualReferenceStart?: string | null;
    manualReferenceEnd?: string | null;
};

type StraordinarioShift = {
    id: string;
    events: StraordinarioEvent[];
    status: 'in_corso' | 'in_attesa_di_approvazione' | 'approvato' | 'rifiutato';
    date: Timestamp;
    approvedHours?: number;
    isAuto?: boolean;
    wasApprovedOnce?: boolean;
    isReapproval?: boolean;
    manualReferenceStart?: string | null;
    manualReferenceEnd?: string | null;
};

type CombinedShiftHistoryItem = 
    | (Shift & { itemType: 'regular' })
    | (StraordinarioShift & { itemType: 'overtime' })
    | { itemType: 'request'; requestData: Request; date: Date; id: string };


type UnlockRequest = {
    id: string;
    startDate: Timestamp;
    type: 'sblocco_timbratura';
}

type ManualBreak = { start: string; end: string; };

type ApprovalContext = {
    shift: Shift | StraordinarioShift;
    ordinaryHours: string;
    overtimeHours: string;
    leaveHours?: string;
    createLeaveRequest?: boolean;
    createOvertimeRecovery?: boolean;
    manualBreak?: ManualBreak;
    isOvertimeShift: boolean;
    ignoreContractualStart: boolean;
    makeupOfDay: string; // New field for makeup day
    useManualReferenceTimes: boolean;
    manualReferenceStart: string;
    manualReferenceEnd: string;
    sendNotification?: boolean;
    customNotificationTitle?: string;
    customNotificationBody?: string;
    isPreviouslyApproved?: boolean;
} | null;

type Request = {
    id: string;
    type: 'ferie' | 'permesso' | 'malattia' | 'straordinario' | 'recupero_straordinari' | 'assenza' | 'anticipo' | 'festivita';
    status: 'in_attesa' | 'approvato' | 'rifiutato';
    startDate: Timestamp;
    endDate: Timestamp;
    hours?: number;
    amount?: number;
    isPaid?: boolean;
    festivitaSubType?: 'goduta' | 'non_goduta';
    holidayName?: string;
    showToOperator?: boolean;
    deductFromOvertime?: boolean;
    associatedShiftId?: string;
    dailyCosts?: { [date: string]: number };
    reason?: string;
    createdAt?: Timestamp;
    viewedByOperator?: boolean;
    applyContractualRate?: boolean;
    balanceDeducted?: boolean;
    deductedFerieHours?: number;
    deductedPermessiHours?: number;
};

type AddRequestContext = {
    date: Date;
    type: 'ferie' | 'permesso' | 'malattia' | 'assenza';
    hours?: string;
    reason?: string;
} | null;

const ITEMS_PER_PAGE = 5;

const SummaryCard = ({ title, value, cost, costClassName, icon: Icon, subtext, extraContent, className, actionButton }: { title: string, value: string | number, cost?: string, costClassName?: string, icon?: React.ElementType, subtext?: string, extraContent?: React.ReactNode, className?: string, actionButton?: React.ReactNode }) => (
    <Card className={cn("p-3 flex flex-col justify-between shadow-xs border transition-colors", className)}>
        <div>
            <div className="flex items-center justify-between gap-1 pb-1">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider truncate" title={title}>{title}</span>
                <div className='flex items-center gap-1 shrink-0'>
                     {actionButton}
                    {Icon && <Icon className="h-3.5 w-3.5 text-muted-foreground/70" />}
                </div>
            </div>
            <div className="text-xs sm:text-sm font-semibold text-muted-foreground mt-0.5">{value}</div>
            {cost && (
                <div className={cn("text-lg sm:text-xl font-bold tracking-tight text-foreground mt-0.5", costClassName)}>
                    {cost}
                </div>
            )}
            {extraContent}
        </div>
        {subtext && <p className="text-[10px] leading-tight text-muted-foreground truncate mt-1.5" title={subtext}>{subtext}</p>}
    </Card>
);

const InfoBox = ({ label, value, subtext }: { label: string, value: string, subtext?: string }) => (
    <div>
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="font-semibold">{value}</p>
        {subtext && <p className="text-[10px] text-purple-700 dark:text-purple-300 font-semibold mt-0.5">{subtext}</p>}
    </div>
);

export default function ShiftApprovalPage() {
    const firestore = useFirestore();
    const { toast } = useToast();
    const params = useParams();
    const router = useRouter();
    const searchParams = useSearchParams();
    const operatorId = params.operatorId as string;
    const initialTab = searchParams.get('tab') === 'report' ? 'report' : 'shifts';
    
    const [operator, setOperator] = useState<Operator | null>(null);
    const [allShifts, setAllShifts] = useState<Shift[]>([]);
    const [overtimeShifts, setOvertimeShifts] = useState<StraordinarioShift[]>([]);
    const [allRequests, setAllRequests] = useState<Request[]>([]);
    const [approvedRequests, setApprovedRequests] = useState<Request[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [detailShift, setDetailShift] = useState<Shift | null>(null);
    const [isDetailOpen, setIsDetailOpen] = useState(false);
    const [shiftToDelete, setShiftToDelete] = useState<Shift | null>(null);
    const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
    const [editingShift, setEditingShift] = useState<Shift | null>(null);
    const [isEditShiftOpen, setIsEditShiftOpen] = useState(false);
    const [detailOvertimeShift, setDetailOvertimeShift] = useState<StraordinarioShift | null>(null);
    const [isDetailOvertimeOpen, setIsDetailOvertimeOpen] = useState(false);
    const [overtimeShiftToDelete, setOvertimeShiftToDelete] = useState<StraordinarioShift | null>(null);
    const [editingOvertimeShift, setEditingOvertimeShift] = useState<StraordinarioShift | null>(null);
    const [isEditOvertimeOpen, setIsEditOvertimeOpen] = useState(false);
    const [isConfirmingOvertimeDelete, setIsConfirmingOvertimeDelete] = useState(false);
    const [editShiftTimes, setEditShiftTimes] = useState({ entrata: '', uscita: '', pausa: '', fine_pausa: '' });
    const [editIgnoreContractual, setEditIgnoreContractual] = useState(false);
    const [editMakeupDay, setEditMakeupDay] = useState('');
    const [editUseManualReference, setEditUseManualReference] = useState(false);
    const [editManualReferenceStart, setEditManualReferenceStart] = useState('');
    const [editManualReferenceEnd, setEditManualReferenceEnd] = useState('');
    const [inlineManualRef, setInlineManualRef] = useState<{
        shiftId: string;
        isOvertime: boolean;
        start: string;
        end: string;
    } | null>(null);
    const [isSavingInlineManualRef, setIsSavingInlineManualRef] = useState(false);
    const [deletingTimbratura, setDeletingTimbratura] = useState<Timbratura | null>(null);
    const [isDeleteTimbraturaDialogOpen, setIsDeleteTimbraturaDialogOpen] = useState(false);
    const [shiftForBreak, setShiftForBreak] = useState<Shift | null>(null);
    const [isMissingBreakConfirmOpen, setIsMissingBreakConfirmOpen] = useState(false);
    const [isAddBreakDialogOpen, setIsAddBreakDialogOpen] = useState(false);
    const [breakTimes, setBreakTimes] = useState<{ start: string, end: string }>({ start: '', end: '' });
    const [approvalContext, setApprovalContext] = useState<ApprovalContext>(null);
    const [isApproveDialogOpen, setIsApproveDialogOpen] = useState(false);
    const [notifSettings, setNotifSettings] = useState<NotificationSettings>(DEFAULT_NOTIFICATION_SETTINGS);

    useEffect(() => {
        if (!firestore) return;
        const unsubscribe = onSnapshot(doc(firestore, 'settings', 'notifications'), (docSnap) => {
            if (docSnap.exists()) {
                setNotifSettings({
                    ...DEFAULT_NOTIFICATION_SETTINGS,
                    ...docSnap.data()
                });
            } else {
                setNotifSettings(DEFAULT_NOTIFICATION_SETTINGS);
            }
        }, (err) => {
            console.error('Errore listener impostazioni notifiche:', err);
        });

        return () => unsubscribe();
    }, [firestore]);
    const [isAddShiftOpen, setIsAddShiftOpen] = useState(false);
    const [isAddRequestOpen, setIsAddRequestOpen] = useState(false);
    const [newShiftDate, setNewShiftDate] = useState<Date | undefined>(new Date());
    const [isMultiSelect, setIsMultiSelect] = useState(false);
    const [multipleShiftDates, setMultipleShiftDates] = useState<Date[]>([]);
    const [newShiftTimes, setNewShiftTimes] = useState({ entrata: '', uscita: '', pausa: '', fine_pausa: '' });
    const [newShiftIgnoreContractual, setNewShiftIgnoreContractual] = useState(false);
    const [newShiftIsMakeup, setNewShiftIsMakeup] = useState(false);
    const [newShiftMakeupDay, setNewShiftMakeupDay] = useState('');
    const [currentPage, setCurrentPage] = useState(0);
    const [overtimeShiftForBreak, setOvertimeShiftForBreak] = useState<StraordinarioShift | null>(null);
    const [isOvertimeMissingBreakConfirmOpen, setIsOvertimeMissingBreakConfirmOpen] = useState(false);
    const [isOvertimeAddBreakDialogOpen, setIsOvertimeAddBreakDialogOpen] = useState(false);
    const [isHelpOpen, setIsHelpOpen] = useState(false);
    const [isConfirmingNoLeave, setIsConfirmingNoLeave] = useState(false);
    const [orphanedEvents, setOrphanedEvents] = useState<Timbratura[]>([]);
    const [eventToDelete, setEventToDelete] = useState<Timbratura | null>(null);
    const [isEditOrphanOpen, setIsEditOrphanOpen] = useState(false);
    const [orphanEditState, setOrphanEditState] = useState<{
        dayDate: Date;
        dayISO: string;
        events: Timbratura[];
        entrata: string;
        uscita: string;
        pausa: string;
        fine_pausa: string;
        ignoreContractualStart: boolean;
        makeupOfDay: string;
    } | null>(null);
    const [isSavingOrphan, setIsSavingOrphan] = useState(false);
    const [requestToApprove, setRequestToApprove] = useState<Request | null>(null);
    const [isPaidForApproval, setIsPaidForApproval] = useState<boolean>(false);
    const [selectedRequestIds, setSelectedRequestIds] = useState<Set<string>>(new Set());
    const [requestTypeFilter, setRequestTypeFilter] = useState<string>('all');
    const [isBatchApprovalOpen, setIsBatchApprovalOpen] = useState(false);
    const [isBatchApproving, setIsBatchApproving] = useState(false);
    const [isSendReminderOpen, setIsSendReminderOpen] = useState(false);
    const [reminderType, setReminderType] = useState<'entrata' | 'uscita' | 'custom'>('entrata');
    const [customReminderMsg, setCustomReminderMsg] = useState('');
    const [isSendingReminder, setIsSendingReminder] = useState(false);
    const [isProcessingApprove, setIsProcessingApprove] = useState(false);

    // State per visualizzazione/modifica assenza ed eventuale recupero da straordinari
    const [selectedRequestForEdit, setSelectedRequestForEdit] = useState<{
        id?: string;
        request?: Request;
        date: Date;
        startDateStr: string;
        endDateStr: string;
        type: 'assenza' | 'recupero_straordinari' | 'ferie' | 'permesso' | 'malattia' | 'anticipo_stipendio';
        status: 'approvato' | 'rifiutato' | 'in_attesa';
        hours: number;
        amount: number;
        isPaid: boolean;
        reason: string;
        deductFromOvertime: boolean;
    } | null>(null);
    const [isAbsenceDialogOpen, setIsAbsenceDialogOpen] = useState(false);
    const [isSavingAbsence, setIsSavingAbsence] = useState(false);
    const [requestsLoaded, setRequestsLoaded] = useState(false);
    const [shiftsLoaded, setShiftsLoaded] = useState(false);
    const [rawClockingDates, setRawClockingDates] = useState<Set<string>>(new Set());
    const [isLeaveBalanceDialogOpen, setIsLeaveBalanceDialogOpen] = useState(false);
    const [isSavingLeaveBalance, setIsSavingLeaveBalance] = useState(false);
    const [leaveBalanceForm, setLeaveBalanceForm] = useState({
        ferieBalance: '0',
        ferieMonthlyAccrual: '0',
        permessiBalance: '0',
        permessiMonthlyAccrual: '0',
        rolBalance: '0',
        bancaOreBalance: '0',
    });
    const ensuredHolidaysRef = React.useRef<Set<string>>(new Set());
    const ensuredAbsencesRef = React.useRef<Set<string>>(new Set());
    const [festivitaDialogState, setFestivitaDialogState] = useState<{
        request: Request;
        date: Date;
        holidayName: string;
        festivitaSubType: 'goduta' | 'non_goduta';
        isPaid: boolean;
        showToOperator: boolean;
        hours: number;
        amount: string;
        reason: string;
    } | null>(null);
    const [isSavingFestivita, setIsSavingFestivita] = useState(false);


    // Monthly Data States (from end-of-month)
    const [currentMonth, setCurrentMonth] = useState<Date>(new Date());
    const [isCleaning, setIsCleaning] = useState(false);
    const [isCleanConfirmOpen, setIsCleanConfirmOpen] = useState(false);
    const [addRequestContext, setAddRequestContext] = useState<AddRequestContext>(null);
    const [requestToDelete, setRequestToDelete] = useState<Request | null>(null);
    const [isDownloading, setIsDownloading] = useState(false);


    const [dailyNotes, setDailyNotes] = useState<DailyNote[]>([]);
    const [editingNote, setEditingNote] = useState<{ date: Date; currentNote: string } | null>(null);
    const [noteContent, setNoteContent] = useState('');


    const contractualStartTime = useMemo(() => {
        if (!newShiftDate || !operator?.workSchedule) return null;
        const dayName = dayIndexToName[getDayFns(newShiftDate)];
        return operator.workSchedule[dayName]?.startTime || null;
    }, [newShiftDate, operator]);
    
    const getShiftDurations = (events: (Timbratura | StraordinarioEvent)[]): { workDuration: number, breakDuration: number, workedMinutes: number } => {
        if (!Array.isArray(events) || events.length < 2) {
            return { workDuration: 0, breakDuration: 0, workedMinutes: 0 };
        }

        const clockInEvent = events.find(e => e.type === 'entrata');
        const clockOutEvent = events.find(e => e.type === 'uscita');

        if (!clockInEvent || !clockOutEvent) {
             return { workDuration: 0, breakDuration: 0, workedMinutes: 0 };
        }
        
        let totalMillis = clockOutEvent.timestamp.toMillis() - clockInEvent.timestamp.toMillis();
        
        let breakDurationMillis = 0;
        let breakStartTs: Timestamp | null = null;
        for (const e of events) {
            if (e.type === 'pausa') breakStartTs = e.timestamp;
            if (e.type === 'fine_pausa' && breakStartTs) {
                breakDurationMillis += e.timestamp.toMillis() - breakStartTs.toMillis();
                breakStartTs = null;
            }
        }
        
        const workedMillis = totalMillis - breakDurationMillis;

        const workDuration = totalMillis > 0 ? Math.round(totalMillis / (1000 * 60)) : 0;
        const breakDuration = breakDurationMillis > 0 ? breakDurationMillis / (1000 * 60) : 0;
        const workedMinutes = workedMillis > 0 ? Math.round(workedMillis / (1000*60)) : 0;

        return { workDuration, breakDuration, workedMinutes };
    };

    const processShift = (events: Timbratura[], leaveDays: Set<string>): Omit<Shift, 'id'> | null => {
        const startTime = events.find(e => e.type === 'entrata')?.timestamp;
        
        if (!startTime) {
            return null;
        }

        const isComplete = events.some(e => e.type === 'uscita');
        const hasPending = events.some(e => e.status === 'sospesa');
        const allConfirmed = events.every(e => e.status === 'confermata');
        const hasRejected = events.some(e => e.status === 'rifiutata');
    
        let status: Shift['status'];
        if (hasRejected) {
            status = 'rifiutato';
        } else if (!isComplete) {
            status = 'in_corso';
        } else if (allConfirmed) {
            status = 'confermato';
        } else if (hasPending && isComplete) {
            status = 'in_sospeso';
        } else {
            status = 'in_sospeso';
        }

        const { workDuration, breakDuration } = getShiftDurations(events);
        
        const shiftDateStr = format(startTime.toDate(), 'yyyy-MM-dd');
        const isOnLeaveDay = leaveDays.has(shiftDateStr);
        const clockInEvent = events.find(e => e.type === 'entrata');
        const clockOutEvent = events.find(e => e.type === 'uscita');
        const isOvertime = clockInEvent?.isOvertime ?? false;
        const ignoreContractualStart = clockInEvent?.ignoreContractualStart ?? false;
        const makeupOfDay = clockInEvent?.makeupOfDay;
        const manualReferenceStart = clockInEvent?.manualReferenceStart ?? null;
        const manualReferenceEnd = clockInEvent?.manualReferenceEnd ?? clockOutEvent?.manualReferenceEnd ?? null;

        return { date: startTime.toDate(), events, status, workDuration, breakDuration, isOnLeaveDay, isOvertime, ignoreContractualStart, makeupOfDay, manualReferenceStart, manualReferenceEnd };
    };

    const splitEventsIntoShifts = (events: Timbratura[]): Timbratura[][] => {
        const sorted = [...events].sort((a, b) => a.timestamp.toMillis() - b.timestamp.toMillis());
        const shiftsList: Timbratura[][] = [];
        let currentShiftEvents: Timbratura[] = [];
        
        for (const event of sorted) {
            if (event.type === 'entrata') {
                if (currentShiftEvents.length > 0) {
                    shiftsList.push(currentShiftEvents);
                    currentShiftEvents = [];
                }
            }
            currentShiftEvents.push(event);
        }
        if (currentShiftEvents.length > 0) {
            shiftsList.push(currentShiftEvents);
        }
        return shiftsList;
    };

     useEffect(() => {
        if (!firestore || !operatorId) {
             router.push('/dashboard');
             return;
        }
        const operatorDocRef = doc(firestore, 'app-users', operatorId);
        const unsubOp = onSnapshot(operatorDocRef, (docSnap) => {
            if (docSnap.exists()) {
                const opData = { id: docSnap.id, ...docSnap.data() } as any;
                setOperator(opData);
                syncMonthlyLeaveAccrual(firestore, opData).catch(err => console.error('Leave accrual sync error:', err));
            } else {
                toast({title: 'Errore', description: 'Operatore non trovato.', variant: 'destructive'});
                router.push('/dashboard');
            }
        });
        return () => unsubOp();
    }, [firestore, operatorId, router, toast]);

    useEffect(() => {
        if (!firestore || !operatorId || !operator) return;
        
        const allClockingsQuery = query(collection(firestore, `app-users/${operatorId}/timbrature`));
        const requestsQuery = query(collection(firestore, `app-users/${operatorId}/requests`));
        const overtimeQuery = query(collection(firestore, `app-users/${operatorId}/straordinari`), orderBy('date', 'desc'));
        const notesQuery = query(collection(firestore, `app-users/${operatorId}/daily-notes`));
        
        const unsubNotes = onSnapshot(notesQuery, (snapshot) => {
            const notesData = snapshot.docs.map(d => ({ date: d.id, ...d.data() } as DailyNote));
            setDailyNotes(notesData);
        });

        const unsubClockings = onSnapshot(allClockingsQuery, async (clockingSnapshot) => {
            const allClockingsFromDb: Timbratura[] = [];
            clockingSnapshot.forEach(doc => {
                allClockingsFromDb.push({ id: doc.id, ...doc.data() } as Timbratura);
            });
            
            const allClockings: Timbratura[] = allClockingsFromDb.filter(event => 
                event.timestamp && typeof event.timestamp.toDate === 'function' && event.status !== 'rifiutata'
            );
            
            allClockings.sort((a, b) => a.timestamp.toMillis() - b.timestamp.toMillis());
            
            const requestSnapshot = await getDocs(requestsQuery);
            const leaveDays = new Set<string>();

            requestSnapshot.forEach(doc => {
                const req = doc.data();
                if ((req.type === 'ferie' || req.type === 'malattia') && req.status === 'approvato') {
                    const start = req.startDate?.toDate ? req.startDate.toDate() : (req.startDate instanceof Date ? req.startDate : null);
                    const end = req.endDate?.toDate ? req.endDate.toDate() : (req.endDate instanceof Date ? req.endDate : start);
                    if (start && end) {
                        for(let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
                            leaveDays.add(format(d, 'yyyy-MM-dd'));
                        }
                    }
                }
            });

            // 1. Separate modern (with shiftId) and legacy (without shiftId) events
            const modernEvents = allClockings.filter(e => e.shiftId);
            const legacyEvents = allClockings.filter(e => !e.shiftId);

            // 2. Process modern events
            const shiftsById: { [id: string]: Timbratura[] } = {};
            for (const event of modernEvents) {
                if (event.shiftId) {
                    if (!shiftsById[event.shiftId]) {
                        shiftsById[event.shiftId] = [];
                    }
                    shiftsById[event.shiftId].push(event);
                }
            }

            // Reconcile orphan exits with open entries on the same calendar day:
            const orphanExitShiftIds = Object.keys(shiftsById).filter(id => {
                const evs = shiftsById[id];
                return !evs.some(e => e.type === 'entrata') && evs.some(e => e.type === 'uscita');
            });

            for (const exitShiftId of orphanExitShiftIds) {
                const exitEvs = shiftsById[exitShiftId];
                const exitEvent = exitEvs.find(e => e.type === 'uscita')!;
                const exitDay = format(exitEvent.timestamp.toDate(), 'yyyy-MM-dd');

                const matchingEntryShiftId = Object.keys(shiftsById).find(id => {
                    if (id === exitShiftId) return false;
                    const evs = shiftsById[id];
                    const hasEntrata = evs.some(e => e.type === 'entrata');
                    const hasUscita = evs.some(e => e.type === 'uscita');
                    if (!hasEntrata || hasUscita) return false;
                    const entryEvent = evs.find(e => e.type === 'entrata')!;
                    return format(entryEvent.timestamp.toDate(), 'yyyy-MM-dd') === exitDay;
                });

                if (matchingEntryShiftId) {
                    shiftsById[matchingEntryShiftId].push(...exitEvs);
                    delete shiftsById[exitShiftId];
                }
            }

            // Also reconcile any unassigned/legacy exits with an open modern shift on the same day
            const remainingLegacyEvents: Timbratura[] = [];
            for (const legEvent of legacyEvents) {
                if (legEvent.type === 'uscita') {
                    const legDay = format(legEvent.timestamp.toDate(), 'yyyy-MM-dd');
                    const matchingEntryShiftId = Object.keys(shiftsById).find(id => {
                        const evs = shiftsById[id];
                        const hasEntrata = evs.some(e => e.type === 'entrata');
                        const hasUscita = evs.some(e => e.type === 'uscita');
                        if (!hasEntrata || hasUscita) return false;
                        const entryEvent = evs.find(e => e.type === 'entrata')!;
                        return format(entryEvent.timestamp.toDate(), 'yyyy-MM-dd') === legDay;
                    });
                    if (matchingEntryShiftId) {
                        shiftsById[matchingEntryShiftId].push(legEvent);
                        continue;
                    }
                }
                remainingLegacyEvents.push(legEvent);
            }

            // Auto-stop at 23:59 any past-day shift where the operator forgot to clock out
            const todayStart = startOfDay(new Date());
            for (const shiftId in shiftsById) {
                const evs = shiftsById[shiftId];
                const entryEv = evs.find(e => e.type === 'entrata');
                const hasExitEv = evs.some(e => e.type === 'uscita');
                if (entryEv && !hasExitEv) {
                    const entryDate = entryEv.timestamp.toDate();
                    if (isBefore(startOfDay(entryDate), todayStart)) {
                        const autoExitDate = set(entryDate, { hours: 23, minutes: 59, seconds: 0, milliseconds: 0 });
                        const autoDocId = `auto_exit_${shiftId}`;
                        const autoExitPayload: Timbratura = {
                            id: autoDocId,
                            userId: operatorId,
                            type: 'uscita',
                            timestamp: Timestamp.fromDate(autoExitDate),
                            latitude: 0,
                            longitude: 0,
                            status: 'sospesa',
                            viewedByOperator: false,
                            shiftId: shiftId,
                            isAuto: true,
                        };
                        evs.push(autoExitPayload);
                        const autoDocRef = doc(firestore, `app-users/${operatorId}/timbrature`, autoDocId);
                        setDoc(autoDocRef, {
                            userId: operatorId,
                            type: 'uscita',
                            timestamp: Timestamp.fromDate(autoExitDate),
                            latitude: 0,
                            longitude: 0,
                            status: 'sospesa',
                            viewedByOperator: false,
                            shiftId: shiftId,
                            isAuto: true,
                        }).catch(err => console.error('Error auto-stopping shift at 23:59:', err));
                    }
                }
            }

            const modernShifts: Shift[] = [];
            for (const shiftId in shiftsById) {
                const dayEvents = shiftsById[shiftId];
                const splitShifts = splitEventsIntoShifts(dayEvents);
                splitShifts.forEach((subEvents, idx) => {
                    const processed = processShift(subEvents, leaveDays);
                    if (processed) {
                        const subShiftId = splitShifts.length > 1 ? `${shiftId}-${idx}` : shiftId;
                        modernShifts.push({ id: subShiftId, ...processed });
                    }
                });
            }

            // 3. Process legacy events
            const legacyShiftsByDay: { [date: string]: Timbratura[] } = {};
            for (const event of remainingLegacyEvents) {
                const dayString = format(event.timestamp.toDate(), 'yyyy-MM-dd');
                if (!legacyShiftsByDay[dayString]) {
                    legacyShiftsByDay[dayString] = [];
                }
                legacyShiftsByDay[dayString].push(event);
            }
            const legacyShifts: Shift[] = [];
            for (const dayString in legacyShiftsByDay) {
                const dayEvents = legacyShiftsByDay[dayString];
                const splitShifts = splitEventsIntoShifts(dayEvents);
                splitShifts.forEach((subEvents, idx) => {
                    const processed = processShift(subEvents, leaveDays);
                    if (processed) {
                        const syntheticId = `legacy-${dayString}-${idx}`;
                        legacyShifts.push({ id: syntheticId, ...processed });
                    }
                });
            }

            // 4. Combine and sort
            const combinedShifts = [...modernShifts, ...legacyShifts];
            combinedShifts.sort((a,b) => {
                const dateA = a.events[0]?.timestamp.toMillis() || 0;
                const dateB = b.events[0]?.timestamp.toMillis() || 0;
                return dateB - dateA;
            });
            
            const clockingDatesSet = new Set<string>();
            allClockings.forEach(e => {
                if (e.status !== 'rifiutata' && e.timestamp?.toDate) {
                    clockingDatesSet.add(format(e.timestamp.toDate(), 'yyyy-MM-dd'));
                }
            });
            setRawClockingDates(clockingDatesSet);
            setAllShifts(combinedShifts);
            setShiftsLoaded(true);
            setIsLoading(false);

            // 5. Update orphan detection
            const allProcessedEventIds = new Set<string>();
            combinedShifts.forEach(shift => {
                shift.events.forEach(event => allProcessedEventIds.add(event.id));
            });

            const logicalOrphans = allClockings.filter(
                e => e.status === 'sospesa' && !allProcessedEventIds.has(e.id)
            );

            const malformedOrphans = allClockingsFromDb.filter(
                event => !event.timestamp || typeof event.timestamp.toDate !== 'function'
            );

            const allOrphans = [...malformedOrphans];
            logicalOrphans.forEach(lo => {
                if (!allOrphans.some(mo => mo.id === lo.id)) {
                    allOrphans.push(lo);
                }
            });

            setOrphanedEvents(allOrphans);

        }, error => {
            console.error(error);
            toast({ title: 'Errore', description: 'Impossibile caricare le timbrature.', variant: 'destructive' });
            setShiftsLoaded(true);
            setIsLoading(false);
        });
        
        const unsubOvertime = onSnapshot(overtimeQuery, (snapshot) => {
            const shifts = snapshot.docs.map(d => ({id: d.id, ...d.data() } as StraordinarioShift));
            setOvertimeShifts(shifts);
        }, error => {
             console.error("Error fetching overtime shifts: ", error);
        });

        const unsubRequests = onSnapshot(requestsQuery, (snapshot) => {
            const reqs = snapshot.docs.map(d => ({ ...d.data(), id: d.id } as Request));
            setAllRequests(reqs);
            setApprovedRequests(reqs.filter(r => r.status === 'approvato'));
            setRequestsLoaded(true);
        }, error => {
            console.error("Error fetching requests: ", error);
            setRequestsLoaded(true);
        });

        return () => {
            unsubClockings();
            unsubOvertime();
            unsubNotes();
            unsubRequests();
        }
    }, [firestore, operatorId, toast, operator]);

    // Auto-generazione richieste in sospeso per le Festività Nazionali Italiane (dal 21/12/2026 in poi, SOLO dopo che il giorno è passato)
    useEffect(() => {
        if (!firestore || !operatorId || !operator || !requestsLoaded || !currentMonth) return;

        const AUTO_START_DATE = startOfDay(new Date(2026, 11, 21)); // 21 Dicembre 2026
        const todayStart = startOfDay(new Date());

        // Rimuovi silenziosamente eventuali festività automatiche premature (di oggi o future) presenti in Firestore su qualsiasi mese
        (allRequests || []).forEach(r => {
            if (r.status === 'in_attesa' && r.id.startsWith('festivita_')) {
                const rDate = r.startDate?.toDate ? startOfDay(r.startDate.toDate()) : null;
                if (rDate && rDate >= todayStart) {
                    deleteDoc(doc(firestore, `app-users/${operatorId}/requests`, r.id)).catch(() => {});
                }
            }
        });

        const monthStart = startOfMonth(currentMonth);
        const monthEnd = endOfMonth(currentMonth);
        const holidays = getHolidaysInInterval(monthStart, monthEnd);
        if (holidays.length === 0) return;

        const empStartDate = parseEmploymentStartDate((operator as any).employmentStartDate);

        holidays.forEach(async (holiday) => {
            const hDay = startOfDay(holiday.date);
            const dateStr = format(holiday.date, 'yyyy-MM-dd');
            const docId = `festivita_${dateStr}`;

            // Non generare mai festività per oggi o giorni futuri (si approvano solo dopo che il giorno è passato)
            if (hDay >= todayStart) {
                return;
            }

            if (isBefore(hDay, AUTO_START_DATE)) {
                return;
            }
            if (empStartDate && isBefore(hDay, startOfDay(empStartDate))) {
                return;
            }

            if (ensuredHolidaysRef.current.has(docId)) return;
            if (typeof window !== 'undefined' && localStorage.getItem(`deleted_${operatorId}_${docId}`) === 'true') {
                ensuredHolidaysRef.current.add(docId);
                return;
            }

            const alreadyExists = (allRequests || []).some(r => {
                if (r.id === docId) return true;
                if (r.type === 'festivita' && r.startDate?.toDate) {
                    return isSameDay(r.startDate.toDate(), holiday.date);
                }
                return false;
            });

            if (alreadyExists) {
                ensuredHolidaysRef.current.add(docId);
                return;
            }

            ensuredHolidaysRef.current.add(docId);

            try {
                const docRef = doc(firestore, `app-users/${operatorId}/requests`, docId);
                const snap = await getDoc(docRef);
                if (!snap.exists()) {
                    const daySchedule = getScheduleForDate(operator, holiday.date);
                    let defaultHours = daySchedule?.totalHours || 0;
                    if (defaultHours <= 0 && operator.workSchedule) {
                        const workingDayHours = Object.values(operator.workSchedule)
                            .map(s => s?.totalHours || 0)
                            .filter(h => h > 0);
                        defaultHours = workingDayHours.length > 0 ? workingDayHours[0] : 1;
                    }
                    if (defaultHours <= 0) defaultHours = 1;
                    const rate = operator.hourlyRate || 0;
                    const defaultAmount = Number((defaultHours * rate).toFixed(2));

                    await setDoc(docRef, {
                        type: 'festivita',
                        festivitaSubType: 'goduta',
                        holidayName: holiday.name,
                        status: 'in_attesa',
                        isPaid: true,
                        startDate: Timestamp.fromDate(startOfDay(holiday.date)),
                        endDate: Timestamp.fromDate(endOfDay(holiday.date)),
                        hours: defaultHours,
                        amount: defaultAmount,
                        dailyCosts: { [dateStr]: defaultAmount },
                        reason: `Festività Nazionale: ${holiday.name}`,
                        createdAt: Timestamp.fromDate(startOfDay(holiday.date)),
                        viewedByOperator: true,
                    });
                }
            } catch (err) {
                console.error('Errore generazione automatica richiesta festività:', err);
            }
        });
    }, [firestore, operatorId, operator, requestsLoaded, currentMonth, allRequests]);

    // Auto-generazione richieste di assenza in sospeso per operatori con turni fissi assegnati (es. Lun-Ven)
    // SOLO dal 21/12/2026 in poi e SOLO dopo che il giorno è passato (il giorno successivo),
    // se non risulta alcuna timbratura (inclusi turni senza pausa) né altra richiesta (ferie/malattia/permesso/festività).
    useEffect(() => {
        if (!firestore || !operatorId || !operator || !requestsLoaded || !shiftsLoaded || !currentMonth) return;

        const AUTO_START_DATE = startOfDay(new Date(2026, 11, 21)); // 21 Dicembre 2026
        const todayStart = startOfDay(new Date());
        const isMonteOre = operator.scheduleType === 'monthly' || operator.scheduleType === 'weekly';

        // Rimuovi silenziosamente eventuali assenze automatiche errate/premature rimaste in Firestore
        (allRequests || []).forEach(r => {
            if (r.status !== 'in_attesa' || !r.id.startsWith('assenza_')) return;
            const rDate = r.startDate?.toDate ? startOfDay(r.startDate.toDate()) : null;
            if (!rDate) return;
            const dStr = format(rDate, 'yyyy-MM-dd');
            const daySched = getScheduleForDate(operator, rDate);
            const hasShift = (allShifts || []).some(s =>
                s.status !== 'rifiutato' &&
                (s.events || []).some(ev => ev.status !== 'rifiutata' && ev.timestamp?.toDate && isSameDay(ev.timestamp.toDate(), rDate))
            );
            const hasOvertime = (overtimeShifts || []).some(s =>
                s.status !== 'rifiutato' && s.date?.toDate && isSameDay(s.date.toDate(), rDate)
            );
            const hasOtherReq = (allRequests || []).some(other => {
                if (other.id === r.id) return false;
                const oStart = other.startDate?.toDate ? startOfDay(other.startDate.toDate()) : null;
                const oEnd = other.endDate?.toDate ? endOfDay(other.endDate.toDate()) : (oStart ? endOfDay(oStart) : null);
                if (!oStart || !oEnd) return false;
                return rDate >= oStart && rDate <= oEnd;
            });
            const isInvalid =
                isMonteOre ||
                rDate >= todayStart ||
                isPublicHoliday(rDate) ||
                !daySched ||
                (daySched.totalHours || 0) <= 0 ||
                rawClockingDates.has(dStr) ||
                hasShift ||
                hasOvertime ||
                hasOtherReq;
            if (isInvalid) {
                deleteDoc(doc(firestore, `app-users/${operatorId}/requests`, r.id)).catch(() => {});
            }
        });

        // Escludi operatori con orario variabile (Monte Ore settimanale/mensile)
        if (isMonteOre) return;
        if (!operator.workSchedule || Object.keys(operator.workSchedule).length === 0) return;

        const monthStart = startOfMonth(currentMonth);
        const monthEnd = endOfMonth(currentMonth);
        const empStartDate = parseEmploymentStartDate((operator as any).employmentStartDate);

        const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });
        daysInMonth.forEach(async (day) => {
            const dStart = startOfDay(day);
            // Solo giorni dal 21/12/2026 in poi e strettamente precedenti ad oggi
            if (isBefore(dStart, AUTO_START_DATE) || dStart >= todayStart) return;
            if (empStartDate && isBefore(dStart, startOfDay(empStartDate))) return;
            if (isPublicHoliday(day)) return;

            const sched = getScheduleForDate(operator, day);
            if (!sched || (sched.totalHours || 0) <= 0) return;

            const dateStr = format(day, 'yyyy-MM-dd');
            const docId = `assenza_${dateStr}`;

            const hasShiftOnDay = (allShifts || []).some(s => {
                if (s.status === 'rifiutato') return false;
                return (s.events || []).some(ev => ev.status !== 'rifiutata' && ev.timestamp?.toDate && isSameDay(ev.timestamp.toDate(), day));
            });
            const hasOvertimeOnDay = (overtimeShifts || []).some(s =>
                s.status !== 'rifiutato' && s.date?.toDate && isSameDay(s.date.toDate(), day)
            );
            const hasRawClockingOnDay = rawClockingDates.has(dateStr);

            if (hasShiftOnDay || hasOvertimeOnDay || hasRawClockingOnDay) {
                return;
            }

            if (ensuredAbsencesRef.current.has(docId)) return;
            if (typeof window !== 'undefined' && localStorage.getItem(`deleted_${operatorId}_${docId}`) === 'true') {
                ensuredAbsencesRef.current.add(docId);
                return;
            }

            const hasRequestOnDay = (allRequests || []).some(r => {
                if (r.id === docId) return true;
                const rStart = r.startDate?.toDate ? startOfDay(r.startDate.toDate()) : null;
                const rEnd = r.endDate?.toDate ? endOfDay(r.endDate.toDate()) : (rStart ? endOfDay(rStart) : null);
                if (!rStart || !rEnd) return false;
                return dStart >= rStart && dStart <= rEnd;
            });
            if (hasRequestOnDay) {
                ensuredAbsencesRef.current.add(docId);
                return;
            }

            ensuredAbsencesRef.current.add(docId);

            try {
                const docRef = doc(firestore, `app-users/${operatorId}/requests`, docId);
                const snap = await getDoc(docRef);
                if (!snap.exists()) {
                    await setDoc(docRef, {
                        type: 'assenza',
                        status: 'in_attesa',
                        isPaid: false,
                        startDate: Timestamp.fromDate(dStart),
                        endDate: Timestamp.fromDate(endOfDay(day)),
                        hours: sched.totalHours,
                        reason: 'Assenza automatica (mancata timbratura su turno assegnato)',
                        createdAt: Timestamp.fromDate(dStart),
                        viewedByOperator: true,
                    });
                }
            } catch (err) {
                console.error('Errore generazione automatica richiesta assenza:', err);
            }
        });
    }, [firestore, operatorId, operator, requestsLoaded, shiftsLoaded, currentMonth, allShifts, overtimeShifts, allRequests, rawClockingDates]);

    const { pendingShifts } = useMemo(() => {
        const pending = allShifts.filter(s => 
            (s.status === 'in_sospeso' || s.status === 'in_corso') && 
            s.status !== 'rifiutato' && 
            !s.events.some(e => e.status === 'rifiutata')
        );
        return { pendingShifts: pending };
    }, [allShifts]);

    const { pendingOvertimeShifts } = useMemo(() => {
        const pending = overtimeShifts.filter(s => s.status === 'in_attesa_di_approvazione' || s.status === 'in_corso');
        return { pendingOvertimeShifts: pending };
    }, [overtimeShifts]);

    const pendingRequests = useMemo(() => {
        if (!requestsLoaded || !shiftsLoaded) return [];
        const todayStart = startOfDay(new Date());
        const isMonteOre = operator?.scheduleType === 'monthly' || operator?.scheduleType === 'weekly';

        return (allRequests || [])
            .filter(r => {
                if (r.status !== 'in_attesa') return false;
                const reqDate = r.startDate?.toDate ? startOfDay(r.startDate.toDate()) : null;

                // Non mostrare mai festività di oggi o future (si approvano solo il giorno successivo)
                if ((r.type === 'festivita' || r.id.startsWith('festivita_')) && reqDate && reqDate >= todayStart) {
                    return false;
                }

                // Non mostrare mai assenze automatiche premature o su giorni con timbrature / altre richieste
                if (r.id.startsWith('assenza_') && reqDate) {
                    if (reqDate >= todayStart) return false;
                    if (isMonteOre) return false;
                    if (isPublicHoliday(reqDate)) return false;
                    const sched = getScheduleForDate(operator, reqDate);
                    if (!sched || (sched.totalHours || 0) <= 0) return false;
                    const dateStr = format(reqDate, 'yyyy-MM-dd');
                    if (rawClockingDates.has(dateStr)) return false;
                    const hasShiftOnDay = (allShifts || []).some(s =>
                        s.status !== 'rifiutato' &&
                        (s.events || []).some(ev => ev.status !== 'rifiutata' && ev.timestamp?.toDate && isSameDay(ev.timestamp.toDate(), reqDate))
                    );
                    if (hasShiftOnDay) return false;
                    const hasOvertimeOnDay = (overtimeShifts || []).some(s =>
                        s.status !== 'rifiutato' && s.date?.toDate && isSameDay(s.date.toDate(), reqDate)
                    );
                    if (hasOvertimeOnDay) return false;
                    const hasOtherRequestOnDay = (allRequests || []).some(other => {
                        if (other.id === r.id) return false;
                        const oStart = other.startDate?.toDate ? startOfDay(other.startDate.toDate()) : null;
                        const oEnd = other.endDate?.toDate ? endOfDay(other.endDate.toDate()) : (oStart ? endOfDay(oStart) : null);
                        if (!oStart || !oEnd) return false;
                        return reqDate >= oStart && reqDate <= oEnd;
                    });
                    if (hasOtherRequestOnDay) return false;
                }

                return true;
            })
            .sort((a, b) => {
                const timeA = a.startDate?.toMillis ? a.startDate.toMillis() : (a.createdAt?.toMillis ? a.createdAt.toMillis() : 0);
                const timeB = b.startDate?.toMillis ? b.startDate.toMillis() : (b.createdAt?.toMillis ? b.createdAt.toMillis() : 0);
                return timeB - timeA;
            });
    }, [allRequests, operator, requestsLoaded, shiftsLoaded, rawClockingDates, allShifts, overtimeShifts]);

    const requestCounts = useMemo(() => {
        const c = { all: pendingRequests.length, malattia: 0, ferie: 0, permesso: 0, assenza: 0, festivita: 0 };
        pendingRequests.forEach(r => {
            if (r.type === 'malattia') c.malattia++;
            else if (r.type === 'ferie') c.ferie++;
            else if (r.type === 'permesso') c.permesso++;
            else if (r.type === 'assenza') c.assenza++;
            else if (r.type === 'festivita') c.festivita++;
        });
        return c;
    }, [pendingRequests]);

    const filteredPendingRequests = useMemo(() => {
        if (requestTypeFilter === 'all') return pendingRequests;
        return pendingRequests.filter(r => r.type === requestTypeFilter);
    }, [pendingRequests, requestTypeFilter]);
    
    const orphanedEventsByDay = useMemo(() => {
        return orphanedEvents.reduce((acc, event) => {
            if (!event.timestamp) return acc;
            const day = startOfDay(event.timestamp.toDate()).toISOString();
            if (!acc[day]) {
                acc[day] = [];
            }
            if (!acc[day].some(e => e.id === event.id)) {
                acc[day].push(event);
            }
            return acc;
        }, {} as Record<string, Timbratura[]>);
    }, [orphanedEvents]);


    const monthlyDataForProcess = useMemo(() => {
        // Only include confirmed shifts and approved overtime shifts
        return {
            timbrature: allShifts
                .filter(s => s.status === 'confermato' && !s.events.some(e => e.status === 'rifiutata'))
                .flatMap(s => s.events),
            requests: (allRequests || []).filter(r => r.status === 'approvato') as Request[],
            dailyNotes: dailyNotes,
            straordinari: overtimeShifts.filter(s => s.status === 'approvato')
        };
    }, [allShifts, allRequests, dailyNotes, overtimeShifts]);

    const { monthlySummary, dailyDetails } = useMemo(() => {
        if (!operator || isLoading || !currentMonth) {
            return { 
                monthlySummary: {
                    ordinaryWorkedDays: 0,
                    ordinaryHours: 0,
                    overtimeHours: 0,
                    ferieCost: 0,
                    permessoCost: 0,
                    absenceDays: 0,
                    malattiaCost: 0,
                    ferieDays: 0,
                    ferieHours: 0,
                    permessoHours: 0,
                    malattiaDays: 0,
                    festiveHours: 0,
                    estimatedTotalCost: 0,
                    expectedMonthlyHours: 0,
                    recuperoStraordinariHours: 0
                } as MonthlySummary, 
                dailyDetails: [] as DailyDetail[] 
            };
        }
        const employmentDate = parseEmploymentStartDate((operator as any).employmentStartDate);
        return processMonthlyData(currentMonth, operator, monthlyDataForProcess as any, employmentDate);
    }, [operator, currentMonth, monthlyDataForProcess, isLoading]);

    const historicalShifts: CombinedShiftHistoryItem[] = useMemo(() => {
        const approvedRegularShifts = allShifts
            .filter(s => s.status === 'confermato' && !s.events.some(e => e.status === 'rifiutata'))
            .map(s => ({ ...s, itemType: 'regular' as const }));
    
        const historicalOvertimeShifts = overtimeShifts
            .filter(s => s.status === 'approvato')
            .map(s => ({ ...s, itemType: 'overtime' as const }));

        const historicalRequestsItems = (allRequests || [])
            .filter(r => r.status === 'approvato')
            .map(r => ({
                id: r.id,
                itemType: 'request' as const,
                requestData: r,
                date: r.startDate?.toDate ? r.startDate.toDate() : new Date()
            }));

        const combined: CombinedShiftHistoryItem[] = [...approvedRegularShifts, ...historicalOvertimeShifts, ...historicalRequestsItems];
    
        combined.sort((a, b) => {
            const getMillis = (item: CombinedShiftHistoryItem) => {
                if (item.itemType === 'regular') return item.events[0]?.timestamp?.toMillis() || 0;
                if (item.itemType === 'overtime') return (item as StraordinarioShift).date?.toMillis?.() || 0;
                return item.requestData.startDate?.toMillis?.() || 0;
            };
            return getMillis(b) - getMillis(a);
        });
    
        return combined;
    }, [allShifts, overtimeShifts, allRequests]);

    const pendingAbsences = useMemo(() => {
        return [];
    }, []);

    if (isLoading || !requestsLoaded || !shiftsLoaded || !operator) return <div className="flex justify-center items-center h-96"><Loader2 className="h-8 w-8 animate-spin"/></div>;
    
    const handleConfirmApprove = () => {
        if (!approvalContext) return;
        
        // Close the confirmation dialog
        setIsConfirmingNoLeave(false);
        
        // Update the approval context: set leave hours to 0 and disable leave request
        // This allows the user to see the change in the summary dialog and click "Approva" again
        setApprovalContext(prev => prev ? ({
            ...prev,
            leaveHours: '0',
            createLeaveRequest: false
        }) : null);
    };

    const handleApproveAbsence = async (date: Date) => {
        if (!firestore || !operatorId || !operator) return;
        try {
            const schedule = getScheduleForDate(operator, date);
            const reqRef = collection(firestore, `app-users/${operatorId}/requests`);
            await addDoc(reqRef, {
                type: 'assenza',
                status: 'approvato',
                startDate: Timestamp.fromDate(startOfDay(date)),
                endDate: Timestamp.fromDate(endOfDay(date)),
                hours: schedule?.totalHours || 0,
                reason: 'Mancata timbratura approvata come assenza',
                createdAt: serverTimestamp(),
                viewedByOperator: true
            });
            toast({
                title: 'Assenza Approvata',
                description: `L'assenza del ${format(date, 'EEEE d MMMM yyyy', { locale: it })} è stata approvata e inserita nel riepilogo turni.`
            });
        } catch (err) {
            console.error('Errore approvazione assenza:', err);
            toast({ title: 'Errore', description: 'Impossibile approvare l\'assenza.', variant: 'destructive' });
        }
    };

    const handleRejectAbsence = async (date: Date) => {
        if (!firestore || !operatorId || !operator) return;
        try {
            const reqRef = collection(firestore, `app-users/${operatorId}/requests`);
            await addDoc(reqRef, {
                type: 'assenza',
                status: 'rifiutato',
                startDate: Timestamp.fromDate(startOfDay(date)),
                endDate: Timestamp.fromDate(endOfDay(date)),
                hours: 0,
                reason: 'Assenza non approvata / Rifiutata',
                createdAt: serverTimestamp(),
                viewedByOperator: true
            });
            toast({
                title: 'Assenza Non Approvata',
                description: `L'assenza del ${format(date, 'EEEE d MMMM yyyy', { locale: it })} è stata contrassegnata come non approvata.`
            });
        } catch (err) {
            console.error('Errore rifiuto assenza:', err);
            toast({ title: 'Errore', description: 'Impossibile registrare il rifiuto.', variant: 'destructive' });
        }
    };

    const handleOpenFestivitaDialog = (reqItem: Request) => {
        const date = reqItem.startDate?.toDate ? reqItem.startDate.toDate() : new Date();
        const holidayName = reqItem.holidayName || getHolidayName(date) || 'Festività Nazionale';
        const daySchedule = getScheduleForDate(operator, date);
        let defaultHours = daySchedule?.totalHours || 0;
        if (defaultHours <= 0 && operator?.workSchedule) {
            const workingDayHours = Object.values(operator.workSchedule)
                .map(s => s?.totalHours || 0)
                .filter(h => h > 0);
            defaultHours = workingDayHours.length > 0 ? workingDayHours[0] : 1;
        }
        if (defaultHours <= 0) defaultHours = 1;

        const hours = reqItem.hours !== undefined && reqItem.hours > 0 ? reqItem.hours : defaultHours;
        const rate = operator?.hourlyRate || 0;
        const initialAmount = reqItem.amount !== undefined
            ? Number(reqItem.amount)
            : Number((hours * rate).toFixed(2));

        setFestivitaDialogState({
            request: reqItem,
            date,
            holidayName,
            festivitaSubType: reqItem.festivitaSubType || 'goduta',
            isPaid: reqItem.isPaid !== false,
            showToOperator: reqItem.showToOperator !== false,
            hours,
            amount: initialAmount.toFixed(2),
            reason: reqItem.reason || `Festività Nazionale: ${holidayName}`
        });
    };

    const handleSaveFestivitaDialog = async (shouldNotify: boolean = false) => {
        if (!festivitaDialogState || !firestore || !operatorId || !operator) return;
        setIsSavingFestivita(true);
        try {
            const { request, date, holidayName, festivitaSubType, isPaid, showToOperator, hours, amount, reason } = festivitaDialogState;
            const parsedAmount = isPaid ? (parseFloat(String(amount).replace(',', '.')) || 0) : 0;
            const finalAmount = Number(parsedAmount.toFixed(2));
            const dateStr = format(date, 'yyyy-MM-dd');
            const docRef = doc(firestore, `app-users/${operatorId}/requests`, request.id);

            await updateDoc(docRef, {
                type: 'festivita',
                festivitaSubType,
                holidayName,
                status: 'approvato',
                isPaid,
                showToOperator,
                hours: isPaid ? (Number(hours) || 0) : 0,
                amount: finalAmount,
                dailyCosts: { [dateStr]: finalAmount },
                reason: reason || `Festività ${festivitaSubType === 'non_goduta' ? 'Non Goduta' : 'Goduta'}: ${holidayName}`,
                viewedByOperator: shouldNotify ? false : true,
                updatedAt: serverTimestamp()
            });

            if (shouldNotify) {
                const dateFormatted = format(date, 'dd MMMM', { locale: it });
                sendNotificationToOperator(firestore, operator.id, {
                    type: 'request_approved',
                    title: isPaid ? 'Festività Retribuita Approvata ✅' : 'Festività Gestita',
                    body: isPaid
                        ? `La festività del ${dateFormatted} (${holidayName}) è stata approvata come Festività Retribuita.`
                        : `La festività del ${dateFormatted} (${holidayName}) è stata registrata.`,
                    variables: {
                        data: dateFormatted,
                        operatore: `${operator.firstName} ${operator.lastName}`.trim(),
                        tipo: isPaid ? 'Festività Retribuita' : 'Festività',
                    },
                    url: '/dashboard'
                });
            }

            toast({
                title: isPaid ? 'Festività Contabilizzata' : 'Festività Non Contabilizzata',
                description: isPaid
                    ? `${holidayName} (${festivitaSubType === 'non_goduta' ? 'Festività Non Goduta' : 'Festività Goduta'}): accreditato importo di € ${finalAmount.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.${shouldNotify ? ' Notifica inviata.' : ''}`
                    : `${holidayName}: registrata come non retribuita (€ 0,00).`
            });
            setFestivitaDialogState(null);
        } catch (err) {
            console.error('Errore salvataggio festività:', err);
            toast({ title: 'Errore', description: 'Impossibile salvare la gestione della festività.', variant: 'destructive' });
        } finally {
            setIsSavingFestivita(false);
        }
    };

    const handleQuickRejectFestivita = async (reqItem: Request) => {
        if (!firestore || !operatorId) return;
        try {
            const date = reqItem.startDate?.toDate ? reqItem.startDate.toDate() : new Date();
            const dateStr = format(date, 'yyyy-MM-dd');
            const docRef = doc(firestore, `app-users/${operatorId}/requests`, reqItem.id);
            await updateDoc(docRef, {
                status: 'approvato',
                isPaid: false,
                hours: 0,
                amount: 0,
                dailyCosts: { [dateStr]: 0 },
                viewedByOperator: true,
                updatedAt: serverTimestamp()
            });
            toast({
                title: 'Festività Non Contabilizzata',
                description: `La festività del ${format(date, 'dd/MM/yyyy')} è stata impostata a € 0,00 (non pagata).`
            });
        } catch (err) {
            console.error('Errore rifiuto festività:', err);
            toast({ title: 'Errore', description: 'Impossibile aggiornare la festività.', variant: 'destructive' });
        }
    };

    const computeRequestDailyCosts = (params: {
        type: string;
        start: Date;
        end: Date;
        hours?: number;
        isPaid: boolean;
        amount?: number;
    }): Record<string, number> => {
        const dailyCosts: Record<string, number> = {};
        if (!operator) return dailyCosts;
        const safeEnd = params.end < params.start ? params.start : params.end;
        const days = eachDayOfInterval({ start: params.start, end: safeEnd });

        if (!params.isPaid) {
            days.forEach(day => {
                dailyCosts[format(day, 'yyyy-MM-dd')] = 0;
            });
            return dailyCosts;
        }

        if (params.type === 'permesso') {
            const cost = (params.hours || 0) * (operator.hourlyRate || 0);
            dailyCosts[format(days[0], 'yyyy-MM-dd')] = cost;
        } else if (params.type === 'ferie') {
            days.forEach(day => {
                const dayName = dayIndexToName[getDayFns(day)];
                const schedHours = operator.workSchedule?.[dayName]?.totalHours || 8;
                dailyCosts[format(day, 'yyyy-MM-dd')] = schedHours * (operator.hourlyRate || 0);
            });
        } else if (params.type === 'malattia') {
            const cost = 8 * (operator.sickLeaveRate || operator.hourlyRate || 0);
            days.forEach(day => {
                dailyCosts[format(day, 'yyyy-MM-dd')] = cost;
            });
        } else if (params.type === 'assenza' || params.type === 'recupero_straordinari') {
            days.forEach(day => {
                dailyCosts[format(day, 'yyyy-MM-dd')] = 0;
            });
        } else if (params.type === 'festivita') {
            days.forEach(day => {
                const amt = params.amount !== undefined ? Number(params.amount) : ((params.hours || 1) * (operator.hourlyRate || 0));
                dailyCosts[format(day, 'yyyy-MM-dd')] = amt;
            });
        }
        return dailyCosts;
    };

    const handleOpenRequestEditDialog = (reqItem: Request) => {
        if (reqItem.type === 'festivita') {
            handleOpenFestivitaDialog(reqItem);
            return;
        }
        const date = reqItem.startDate?.toDate ? reqItem.startDate.toDate() : new Date();
        const endDate = reqItem.endDate?.toDate ? reqItem.endDate.toDate() : date;
        const schedule = getScheduleForDate(operator, date);
        const defaultHours = reqItem.hours !== undefined ? reqItem.hours : (reqItem.type === 'permesso' ? (schedule?.totalHours || 0) : 0);

        setSelectedRequestForEdit({
            id: reqItem.id,
            request: reqItem,
            date,
            startDateStr: format(date, 'yyyy-MM-dd'),
            endDateStr: format(endDate, 'yyyy-MM-dd'),
            type: reqItem.type as any,
            status: reqItem.status,
            hours: defaultHours,
            amount: Number((reqItem as any).amount) || 0,
            isPaid: (reqItem as any).isPaid === true,
            reason: reqItem.reason || '',
            deductFromOvertime: reqItem.deductFromOvertime === true || reqItem.type === 'recupero_straordinari'
        });
        setIsAbsenceDialogOpen(true);
    };

    const handleOpenPendingAbsenceDialog = (absence: { date: Date; contractualHours?: number }) => {
        const schedule = getScheduleForDate(operator, absence.date);
        const defaultHours = absence.contractualHours !== undefined ? absence.contractualHours : (schedule?.totalHours || 0);
        const dateStr = format(absence.date, 'yyyy-MM-dd');

        setSelectedRequestForEdit({
            date: absence.date,
            startDateStr: dateStr,
            endDateStr: dateStr,
            type: 'assenza',
            status: 'approvato',
            hours: defaultHours,
            amount: 0,
            isPaid: false,
            reason: 'Mancata timbratura',
            deductFromOvertime: false
        });
        setIsAbsenceDialogOpen(true);
    };

    const handleSaveAbsenceEdit = async () => {
        if (!selectedRequestForEdit || !firestore || !operatorId || !operator) return;
        setIsSavingAbsence(true);
        try {
            const isRecupero = selectedRequestForEdit.type === 'recupero_straordinari' || selectedRequestForEdit.deductFromOvertime;
            const hoursVal = Number(selectedRequestForEdit.hours) || 0;
            const parsedStart = selectedRequestForEdit.startDateStr
                ? parse(selectedRequestForEdit.startDateStr, 'yyyy-MM-dd', new Date())
                : selectedRequestForEdit.date;
            const parsedEndRaw = selectedRequestForEdit.endDateStr
                ? parse(selectedRequestForEdit.endDateStr, 'yyyy-MM-dd', new Date())
                : parsedStart;
            const parsedEnd = parsedEndRaw < parsedStart ? parsedStart : parsedEndRaw;
            const dateStr = format(parsedStart, 'yyyy-MM-dd');

            const basePayload: Record<string, any> = {
                type: selectedRequestForEdit.type,
                status: selectedRequestForEdit.status,
                startDate: Timestamp.fromDate(startOfDay(parsedStart)),
                endDate: Timestamp.fromDate(endOfDay(parsedEnd)),
                hours: hoursVal,
                reason: selectedRequestForEdit.reason || (isRecupero ? 'Recuperato dagli straordinari' : ''),
                deductFromOvertime: isRecupero,
                isPaid: selectedRequestForEdit.isPaid === true,
                updatedAt: serverTimestamp()
            };

            if (selectedRequestForEdit.type === 'anticipo_stipendio') {
                basePayload.amount = Number(selectedRequestForEdit.amount) || 0;
            }

            if (selectedRequestForEdit.status === 'approvato') {
                basePayload.dailyCosts = computeRequestDailyCosts({
                    type: selectedRequestForEdit.type,
                    start: parsedStart,
                    end: parsedEnd,
                    hours: hoursVal,
                    isPaid: selectedRequestForEdit.isPaid === true,
                    amount: selectedRequestForEdit.amount
                });
            }

            const prevReq = selectedRequestForEdit.request;
            const prevDeductedFerie = prevReq?.balanceDeducted ? (Number(prevReq.deductedFerieHours) || 0) : 0;
            const prevDeductedPermessi = prevReq?.balanceDeducted ? (Number(prevReq.deductedPermessiHours) || 0) : 0;

            const newUsage = selectedRequestForEdit.status === 'approvato'
                ? computeRequestLeaveUsage({
                    type: selectedRequestForEdit.type,
                    startDate: parsedStart,
                    endDate: parsedEnd,
                    hours: hoursVal,
                    deductFromOvertime: isRecupero
                }, operator)
                : { ferieHours: 0, permessiHours: 0 };

            const ferieDelta = prevDeductedFerie - newUsage.ferieHours;
            const permessiDelta = prevDeductedPermessi - newUsage.permessiHours;

            basePayload.balanceDeducted = (newUsage.ferieHours > 0 || newUsage.permessiHours > 0);
            basePayload.deductedFerieHours = newUsage.ferieHours;
            basePayload.deductedPermessiHours = newUsage.permessiHours;

            if (selectedRequestForEdit.id) {
                const reqRef = doc(firestore, `app-users/${operatorId}/requests`, selectedRequestForEdit.id);
                await updateDoc(reqRef, basePayload);
            } else {
                const reqRef = collection(firestore, `app-users/${operatorId}/requests`);
                await addDoc(reqRef, {
                    ...basePayload,
                    reason: basePayload.reason || 'Mancata timbratura approvata come assenza',
                    createdAt: serverTimestamp(),
                    viewedByOperator: true
                });
            }

            if (ferieDelta !== 0 || permessiDelta !== 0) {
                await adjustOperatorLeaveBalance(firestore, operatorId, {
                    ferieHours: ferieDelta,
                    permessiHours: permessiDelta
                });
            }

            if (isRecupero && hoursVal > 0) {
                const noteRef = doc(firestore, `app-users/${operatorId}/dailyNotes`, dateStr);
                const noteText = `${hoursVal} ${hoursVal === 1 ? 'ora ordinaria recuperata' : 'ore ordinarie recuperate'} dagli straordinari`;
                await setDoc(noteRef, {
                    date: dateStr,
                    note: noteText,
                    publicNote: noteText,
                    showOnMonthlyReport: true,
                    showOnEOMReport: true,
                    updatedAt: serverTimestamp()
                }, { merge: true });
            }

            toast({
                title: isRecupero ? 'Recupero Straordinari Salvato' : 'Modifica Salvata',
                description: isRecupero 
                    ? `L'assenza del ${format(parsedStart, 'dd/MM/yyyy')} è stata recuperata dagli straordinari (${hoursVal}h ordinarie).`
                    : `La richiesta per il ${format(parsedStart, 'dd/MM/yyyy')} è stata aggiornata.`
            });
            setIsAbsenceDialogOpen(false);
            setSelectedRequestForEdit(null);
        } catch (error) {
            console.error('Errore salvataggio modifica assenza:', error);
            toast({ title: 'Errore', description: 'Impossibile salvare la modifica.', variant: 'destructive' });
        } finally {
            setIsSavingAbsence(false);
        }
    };

    const handleOpenLeaveBalanceDialog = () => {
        if (!operator) return;
        setLeaveBalanceForm({
            ferieBalance: String(roundLeaveValue((operator as any).ferieBalance || 0)),
            ferieMonthlyAccrual: String(roundLeaveValue((operator as any).ferieMonthlyAccrual || 0)),
            permessiBalance: String(roundLeaveValue((operator as any).permessiBalance || 0)),
            permessiMonthlyAccrual: String(roundLeaveValue((operator as any).permessiMonthlyAccrual || 0)),
            rolBalance: String(roundLeaveValue((operator as any).rolBalance || 0)),
            bancaOreBalance: String(roundLeaveValue((operator as any).bancaOreBalance || 0)),
        });
        setIsLeaveBalanceDialogOpen(true);
    };

    const handleSaveLeaveBalance = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!firestore || !operator) return;
        setIsSavingLeaveBalance(true);
        try {
            const ferieBal = roundLeaveValue(parseFloat(leaveBalanceForm.ferieBalance.replace(',', '.')) || 0);
            const ferieAcc = roundLeaveValue(parseFloat(leaveBalanceForm.ferieMonthlyAccrual.replace(',', '.')) || 0);
            const permBal = roundLeaveValue(parseFloat(leaveBalanceForm.permessiBalance.replace(',', '.')) || 0);
            const permAcc = roundLeaveValue(parseFloat(leaveBalanceForm.permessiMonthlyAccrual.replace(',', '.')) || 0);
            const rolBal = roundLeaveValue(parseFloat(leaveBalanceForm.rolBalance.replace(',', '.')) || 0);
            const bancaBal = roundLeaveValue(parseFloat(leaveBalanceForm.bancaOreBalance.replace(',', '.')) || 0);
            const currentYM = getCurrentYearMonth();

            const patch: Record<string, any> = {
                ferieBalance: ferieBal,
                ferieMonthlyAccrual: ferieAcc,
                permessiBalance: permBal,
                permessiMonthlyAccrual: permAcc,
                rolBalance: rolBal,
                bancaOreBalance: bancaBal,
            };
            if (ferieAcc > 0 && !(operator as any).lastFerieAccrualMonth) {
                patch.lastFerieAccrualMonth = currentYM;
            }
            if (permAcc > 0 && !(operator as any).lastPermessiAccrualMonth) {
                patch.lastPermessiAccrualMonth = currentYM;
            }

            await updateDoc(doc(firestore, 'app-users', operator.id), patch);
            toast({ title: 'Saldi Aggiornati', description: 'Saldi Ferie, Ex.Fest., ROL/PAR e Banca Ore aggiornati.' });
            setIsLeaveBalanceDialogOpen(false);
        } catch (err) {
            console.error('Errore salvataggio saldi ferie/permessi:', err);
            toast({ title: 'Errore', description: 'Impossibile aggiornare i saldi.', variant: 'destructive' });
        } finally {
            setIsSavingLeaveBalance(false);
        }
    };

    const handleApprovalClick = async (context: ApprovalContext, shouldNotify: boolean = false) => {
        if (!context || isProcessingApprove) return;
        setIsProcessingApprove(true);
        try {
            const { leaveHours, createLeaveRequest, createOvertimeRecovery, isOvertimeShift } = context;
        
            if (isOvertimeShift) {
                 await handleOvertimeShiftAction(context.shift as StraordinarioShift, 'approve', shouldNotify);
                 return;
            } else {
                const hasLeaveHours = parseFloat(leaveHours || '0') > 0;
                if (hasLeaveHours && !createLeaveRequest && !createOvertimeRecovery) {
                     setApprovalContext({ ...context, sendNotification: shouldNotify });
                     setIsConfirmingNoLeave(true); // Ask for confirmation
                     return;
                }
            }
            
            await handleRegularShiftApproval(context, shouldNotify);
        } finally {
            setIsProcessingApprove(false);
        }
    };
    
const handleRegularShiftApproval = async (currentContext: ApprovalContext, shouldNotify: boolean = false) => {
    if (!currentContext || currentContext.isOvertimeShift || !firestore || !operator) return;

    const { shift, ordinaryHours, overtimeHours, leaveHours, createLeaveRequest, createOvertimeRecovery, manualBreak, ignoreContractualStart, makeupOfDay, useManualReferenceTimes, manualReferenceStart, manualReferenceEnd } = currentContext;
    const regularShift = shift as Shift;
    const savedManualRefStart = useManualReferenceTimes && manualReferenceStart && /^\d{1,2}:\d{2}$/.test(manualReferenceStart.trim()) ? manualReferenceStart.trim() : null;
    const savedManualRefEnd = useManualReferenceTimes && manualReferenceEnd && /^\d{1,2}:\d{2}$/.test(manualReferenceEnd.trim()) ? manualReferenceEnd.trim() : null;

    const validationError = validateShiftBeforeApproval(regularShift);
    if (validationError) {
        toast({ title: 'Impossibile approvare il turno', description: validationError, variant: 'destructive' });
        return;
    }

    const approvedOrdinary = parseHoursInput(ordinaryHours);
    const approvedOvertime = parseHoursInput(overtimeHours);
    const approvedLeave = (createLeaveRequest && leaveHours) ? parseHoursInput(leaveHours) : 0;
    const approvedRecupero = (createOvertimeRecovery && leaveHours) ? parseHoursInput(leaveHours) : 0;

    const stableShiftId = regularShift.id;
    
    if (!stableShiftId) {
        toast({ title: 'Errore Critico', description: 'Impossibile trovare un ID stabile per il turno.', variant: 'destructive' });
        return;
    }

    const requestsRef = collection(firestore, `app-users/${operator.id}/requests`);
    const q = query(requestsRef, where('associatedShiftId', '==', stableShiftId));
    const existingRequestsSnap = await getDocs(q);

    const batch = writeBatch(firestore);
    const timbratureRef = collection(firestore, `app-users/${operator.id}/timbrature`);

    existingRequestsSnap.forEach(doc => {
        batch.delete(doc.ref);
    });

    // Se è un turno di recupero di una giornata precedente, cancella qualsiasi richiesta di assenza registrata per quel giorno
    if (makeupOfDay) {
        const assenzaQ = query(requestsRef, where('type', '==', 'assenza'));
        const assenzaSnap = await getDocs(assenzaQ);
        assenzaSnap.forEach(docSnap => {
            const rData = docSnap.data();
            if (rData.startDate?.toDate) {
                const rStartStr = format(rData.startDate.toDate(), 'yyyy-MM-dd');
                if (rStartStr === makeupOfDay) {
                    batch.delete(docSnap.ref);
                }
            }
        });
    }
    
    const clockInEvent = regularShift.events.find(e => e.type === 'entrata');
    if (clockInEvent) {
        const clockInRef = doc(timbratureRef, clockInEvent.id);
        batch.update(clockInRef, { 
            approvedOrdinaryHours: approvedOrdinary, 
            approvedOvertimeHours: approvedOvertime 
        });
    }

    regularShift.events.forEach(event => {
        const docRef = doc(timbratureRef, event.id);
        const updateData: any = {
            status: 'confermata',
            wasApprovedOnce: true,
            viewedByOperator: false,
            shiftId: stableShiftId 
        };
        if (event.isRectified) {
            updateData.isRectified = true;
        }
        if (event.originalTime) {
            updateData.originalTime = event.originalTime;
        }
        if (event.type === 'entrata') {
            updateData.ignoreContractualStart = ignoreContractualStart;
            updateData.manualReferenceStart = savedManualRefStart;
            updateData.manualReferenceEnd = savedManualRefEnd;
            if (makeupOfDay) {
                updateData.makeupOfDay = makeupOfDay;
            } else {
                // Ensure field is removed if empty
                updateData.makeupOfDay = null;
            }
        }
        if (event.type === 'uscita') {
            updateData.manualReferenceEnd = savedManualRefEnd;
        }
        batch.update(docRef, updateData);
    });
    
    if (manualBreak && manualBreak.start && manualBreak.end) {
        const shiftDate = regularShift.events[0].timestamp.toDate();

        const createTimestamp = (time: string): Timestamp => {
            const [hours, minutes] = time.split(':').map(Number);
            return Timestamp.fromDate(set(shiftDate, { hours, minutes, seconds: 0, milliseconds: 0 }));
        };

        const breakStartRef = doc(timbratureRef);
        batch.set(breakStartRef, {
            userId: operator.id, type: 'pausa', timestamp: createTimestamp(manualBreak.start),
            status: 'confermata', viewedByOperator: false, shiftId: stableShiftId, isAuto: true
        });
        const breakEndRef = doc(timbratureRef);
        batch.set(breakEndRef, {
            userId: operator.id, type: 'fine_pausa', timestamp: createTimestamp(manualBreak.end),
            status: 'confermata', viewedByOperator: false, shiftId: stableShiftId, isAuto: true
        });
    }

    if (approvedLeave > 0) {
        const leaveRequest = {
            userId: operator.id,
            type: 'permesso' as const,
            status: 'approvato' as const,
            startDate: Timestamp.fromDate(regularShift.date),
            endDate: Timestamp.fromDate(regularShift.date),
            hours: approvedLeave,
            reason: 'Permesso generato da ammanco ore',
            createdAt: serverTimestamp(),
            viewedByOperator: false,
            associatedShiftId: stableShiftId,
        };
        const newRequestRef = doc(collection(firestore, `app-users/${operator.id}/requests`));
        batch.set(newRequestRef, leaveRequest);
    }

    if (approvedRecupero > 0) {
        const recuperoRequest = {
            userId: operator.id,
            type: 'recupero_straordinari' as const,
            status: 'approvato' as const,
            startDate: Timestamp.fromDate(regularShift.date),
            endDate: Timestamp.fromDate(regularShift.date),
            hours: approvedRecupero,
            reason: 'Recupero ore da straordinari',
            createdAt: serverTimestamp(),
            viewedByOperator: false,
            associatedShiftId: stableShiftId,
        };
        const newRequestRef = doc(collection(firestore, `app-users/${operator.id}/requests`));
        batch.set(newRequestRef, recuperoRequest);
    }

    try {
        await batch.commit();
        toast({ title: 'Successo', description: 'Turno approvato e richieste registrate.' });
        
        // Invia notifica push sul telefono dell'operatore solo se confermato dall'amministratore
        if (shouldNotify) {
            const shiftDateFormatted = format(regularShift.date, 'dd MMMM', { locale: it });
            const ordinarieText = formatHoursLabel(approvedOrdinary, 'ordinarie');
            const straordinarieText = formatHoursLabel(approvedOvertime, 'straordinarie');
            const totaleOre = approvedOrdinary + approvedOvertime;
            const totaleText = formatHoursLabel(totaleOre, 'totale');

            // Se l'amministratore ha modificato il messaggio nel pop-up di approvazione, invia esattamente quello!
            const customTitleToSend = currentContext.customNotificationTitle;
            const customBodyToSend = currentContext.customNotificationBody;

            const tplTitle = notifSettings.templateShiftApprovedTitle || DEFAULT_NOTIFICATION_SETTINGS.templateShiftApprovedTitle || 'Turno Approvato ✅';
            const tplBody = notifSettings.templateShiftApprovedBody || DEFAULT_NOTIFICATION_SETTINGS.templateShiftApprovedBody || "Ciao {operatore}. Il tuo turno del {data} è stato approvato dall'amministratore. Totale: {ordinarie} e {straordinarie}.";

            let defaultTitle = applyTemplate(tplTitle, {
                operatore: `${operator.firstName} ${operator.lastName}`.trim(),
                data: shiftDateFormatted,
                ordinarie: ordinarieText,
                straordinarie: straordinarieText,
                totale: totaleText,
                ore: totaleText,
            });

            let defaultBody = applyTemplate(tplBody, {
                operatore: `${operator.firstName} ${operator.lastName}`.trim(),
                data: shiftDateFormatted,
                ordinarie: ordinarieText,
                straordinarie: straordinarieText,
                totale: totaleText,
                ore: totaleText,
            });

            // Se è un turno di recupero, invia il messaggio specifico che il turno è stato recuperato e non risulta l'assenza!
            if (makeupOfDay) {
                const makeupDateObj = parse(makeupOfDay, 'yyyy-MM-dd', new Date());
                const makeupDateFormatted = format(makeupDateObj, 'dd MMMM', { locale: it });
                defaultTitle = 'Turno di Recupero Approvato ✅';
                defaultBody = `Ciao ${operator.firstName} ${operator.lastName}. Il tuo turno di recupero del ${makeupDateFormatted} (svolto il ${shiftDateFormatted}) è stato approvato dall'amministratore. Non risulta alcuna assenza. Totale: ${ordinarieText}${straordinarieText ? ` e ${straordinarieText}` : ''}.`;
            }

            sendNotificationToOperator(firestore, operator.id, {
                type: 'shift_approved',
                title: customTitleToSend || defaultTitle,
                body: customBodyToSend || defaultBody,
                customTitle: customTitleToSend,
                customBody: customBodyToSend,
                variables: {
                    data: shiftDateFormatted,
                    operatore: `${operator.firstName} ${operator.lastName}`.trim(),
                    ordinarie: ordinarieText,
                    straordinarie: straordinarieText,
                    totale: totaleText,
                    ore: totaleText,
                },
                url: '/dashboard'
            });
        }
    } catch (err) {
        console.error(err);
        toast({ title: 'Errore', description: 'Impossibile approvare il turno.', variant: 'destructive' });
    } finally {
        setIsApproveDialogOpen(false);
        setApprovalContext(null);
        setIsDetailOpen(false);
    }
};

    const handleApproveRectification = async (event: Timbratura, currentShift: Shift | null) => {
        if (!firestore || !operator || !event.suggestedTime || !currentShift) return;

        try {
            const [hours, minutes] = event.suggestedTime.split(':').map(Number);
            const eventDate = event.timestamp.toDate();
            const newDate = set(eventDate, { hours, minutes, seconds: 0, milliseconds: 0 });
            
            const docRef = doc(firestore, `app-users/${operator.id}/timbrature`, event.id);
            const targetStatus = currentShift.status === 'confermato' ? 'confermata' : 'sospesa';

            const originalTimeStr = event.originalTime || format(eventDate, 'HH:mm');

            await updateDoc(docRef, {
                timestamp: Timestamp.fromDate(newDate),
                status: targetStatus,
                rectificationStatus: 'approvata',
                originalTime: originalTimeStr,
                isAuto: false,
                isRectified: true,
                suggestedTime: null,
                viewedByOperator: false
            });

            toast({ title: 'Rettifica applicata', description: 'Rettifica applicata con successo. Clicca su "Approva Turno" quando sei pronto per approvare il turno.' });
            
            if (detailShift) {
                const updatedEvents = detailShift.events.map(e => 
                    e.id === event.id 
                        ? { ...e, timestamp: Timestamp.fromDate(newDate), status: targetStatus as any, rectificationStatus: 'approvata', originalTime: originalTimeStr, isAuto: false, isRectified: true, suggestedTime: undefined } as Timbratura
                        : e
                );
                const processed = processShift(updatedEvents, new Set());
                if (processed) {
                    const updatedShift = { ...detailShift, ...processed, events: updatedEvents };
                    setDetailShift(updatedShift);
                }
            }
        } catch (error) {
            console.error("Error approving rectification:", error);
            toast({ title: 'Errore', description: 'Impossibile applicare la rettifica.', variant: 'destructive' });
        }
    };

    const handleRejectRectification = async (event: Timbratura, currentShift: Shift | null) => {
        if (!firestore || !operator || !currentShift) return;

        try {
            const docRef = doc(firestore, `app-users/${operator.id}/timbrature`, event.id);
            const isShiftInProgress = currentShift.status === 'in_corso';
            
            const eventTimeStr = event.timestamp?.toDate ? format(event.timestamp.toDate(), 'HH:mm') : '';
            if (event.isAuto || eventTimeStr === '23:59') {
                await updateDoc(docRef, {
                    status: 'sospesa',
                    rectificationStatus: 'rifiutata',
                    suggestedTime: null,
                    viewedByOperator: false
                });

                toast({ title: 'Rettifica rifiutata', description: 'Richiesta rifiutata. Imposta l\'orario di uscita effettivo tramite "Modifica" prima di approvare il turno.' });

                if (detailShift) {
                    const updatedEvents = detailShift.events.map(e =>
                        e.id === event.id
                            ? { ...e, status: 'sospesa' as const, rectificationStatus: 'rifiutata', suggestedTime: undefined } as Timbratura
                            : e
                    );
                    const processed = processShift(updatedEvents, new Set());
                    if (processed) {
                        setDetailShift({ ...detailShift, ...processed, events: updatedEvents });
                    }
                }
            } else if (event.originalTime) {
                const targetStatus = isShiftInProgress ? 'sospesa' : 'confermata';
                await updateDoc(docRef, {
                    status: targetStatus,
                    rectificationStatus: 'rifiutata',
                    viewedByOperator: false
                });
                
                toast({ title: 'Successo', description: 'Richiesta di rettifica rifiutata. Ripristinato orario originale.' });
                
                if (detailShift) {
                    const updatedEvents = detailShift.events.map(e => 
                        e.id === event.id 
                            ? { ...e, status: targetStatus as any, rectificationStatus: 'rifiutata' } as Timbratura
                            : e
                    );
                    const processed = processShift(updatedEvents, new Set());
                    if (processed) {
                        setDetailShift({ ...detailShift, ...processed, events: updatedEvents });
                    }
                }
            } else {
                await updateDoc(docRef, {
                    status: 'rifiutata',
                    rectificationStatus: 'rifiutata',
                    viewedByOperator: false
                });
                
                toast({ title: 'Successo', description: 'Richiesta di rettifica rifiutata.' });
                
                if (detailShift) {
                    const updatedEvents = detailShift.events.map(e => 
                        e.id === event.id 
                            ? { ...e, status: 'rifiutata' as const, rectificationStatus: 'rifiutata' } as Timbratura
                            : e
                    );
                    const processed = processShift(updatedEvents, new Set());
                    if (processed) {
                        setDetailShift({ ...detailShift, ...processed, events: updatedEvents });
                    } else {
                        setIsDetailOpen(false);
                    }
                }
            }
        } catch (error) {
            console.error("Error rejecting rectification:", error);
            toast({ title: 'Errore', description: 'Impossibile rifiutare la rettifica.', variant: 'destructive' });
        }
    };
    
     const handleRejectShift = async (shiftToReject: Shift | null) => {
        if (!firestore || !operator || !shiftToReject) return;
        const batch = writeBatch(firestore);
        const timbratureCollectionRef = collection(firestore, `app-users/${operator.id}/timbrature`);

        shiftToReject.events.forEach(event => {
            const docRef = doc(timbratureCollectionRef, event.id);
            batch.update(docRef, { status: 'rifiutata', viewedByOperator: false });
        });
         
        await batch.commit().then(() => {
            toast({ title: 'Successo', description: 'Turno rifiutato.' });
            setIsDetailOpen(false);
            setAllShifts(prev => prev.filter(s => s.id !== shiftToReject.id));
        }).catch(err => {
            console.error(err);
            toast({ title: 'Errore', description: 'Impossibile rifiutare il turno.', variant: 'destructive' });
        });
    };

    const handleDeleteShift = async () => {
        if (!firestore || !shiftToDelete || !operator) return;
        
        const batch = writeBatch(firestore);

        shiftToDelete.events.forEach(event => {
            const docRef = doc(firestore, `app-users/${operator.id}/timbrature`, event.id);
            batch.delete(docRef);
        });

        if (shiftToDelete.id) {
            const requestsRef = collection(firestore, `app-users/${operator.id}/requests`);
            const q = query(requestsRef, where('associatedShiftId', '==', shiftToDelete.id));
            const requestsSnap = await getDocs(q);
            requestsSnap.forEach(d => batch.delete(d.ref));
        }

        try {
            await batch.commit();
            toast({ title: 'Successo', description: 'Turno eliminato.' });
        } catch (err) {
            console.error(err);
            toast({ title: 'Errore', description: 'Impossibile eliminare il turno.', variant: 'destructive' });
        } finally {
            setIsDetailOpen(false);
            setShiftToDelete(null);
            setIsConfirmingDelete(false);
        }
    };

    const handleOpenEditDialog = (shift: Shift) => {
        const wasApproved = Boolean(
            shift.status === 'confermato' || 
            shift.wasApprovedOnce || 
            shift.isReapproval || 
            shift.events.some(e => e.status === 'confermata' || e.wasApprovedOnce)
        );
        const shiftWithMeta = { ...shift, wasApprovedOnce: wasApproved, isReapproval: wasApproved };
        setEditingShift(shiftWithMeta);
        const times = { entrata: '', uscita: '', pausa: '', fine_pausa: '' };
        shift.events.forEach(e => {
            if (times[e.type] === '') { 
               times[e.type] = format(e.timestamp.toDate(), 'HH:mm');
            }
        });
        setEditShiftTimes(times);
        setEditIgnoreContractual(shift.ignoreContractualStart || false);
        setEditMakeupDay(shift.makeupOfDay || '');
        const clockInEvent = shift.events.find(e => e.type === 'entrata');
        const clockOutEvent = shift.events.find(e => e.type === 'uscita');
        const existingManualStart = (clockInEvent as any)?.manualReferenceStart || '';
        const existingManualEnd = (clockInEvent as any)?.manualReferenceEnd || (clockOutEvent as any)?.manualReferenceEnd || '';
        const hasManualRef = Boolean(existingManualStart || existingManualEnd);
        setEditUseManualReference(hasManualRef);
        setEditManualReferenceStart(existingManualStart || times.entrata || '');
        setEditManualReferenceEnd(existingManualEnd || times.uscita || '');
        setIsEditShiftOpen(true);
    };

    /**
     * Returns true if the pause (start..end) is fully contained within the shift's entry..exit window.
     * Returns an error message string if the pause is invalid.
     */
    const validatePauseWithinShift = (
        entrata: string, uscita: string,
        pausaStart: string, pausaEnd: string,
        shiftDate: Date
    ): string | null => {
        const toMs = (time: string) => {
            const [h, m] = time.split(':').map(Number);
            return set(shiftDate, { hours: h, minutes: m, seconds: 0, milliseconds: 0 }).getTime();
        };
        const entryMs = toMs(entrata);
        const exitMs  = uscita ? toMs(uscita) : null;
        const pStartMs = toMs(pausaStart);
        const pEndMs   = toMs(pausaEnd);

        if (pStartMs < entryMs || (exitMs !== null && pStartMs > exitMs)) {
            return `L'inizio della pausa (${pausaStart}) non rientra nell'orario del turno (${entrata}–${uscita || '?'}).`;
        }
        if (exitMs !== null && pEndMs > exitMs) {
            return `La fine della pausa (${pausaEnd}) supera l'orario di uscita del turno (${uscita}).`;
        }
        if (pStartMs >= pEndMs) {
            return `L'inizio della pausa (${pausaStart}) deve essere precedente alla fine (${pausaEnd}).`;
        }
        return null;
    };

    const handleEditShift = async () => {
        if (!firestore || !editingShift || !editShiftTimes.entrata || !operator) {
            toast({ title: 'Dati mancanti', description: 'L\'orario di entrata è obbligatorio.', variant: 'destructive' });
            return;
        }

        const shiftDateForCheck = editingShift.events[0]?.timestamp?.toDate ? editingShift.events[0].timestamp.toDate() : editingShift.date;
        const isPastShift = isBefore(startOfDay(shiftDateForCheck), startOfDay(new Date()));
        const hadExit = editingShift.events.some(e => e.type === 'uscita');

        if ((isPastShift || hadExit) && !editShiftTimes.uscita) {
            toast({ title: 'Orario di uscita mancante', description: 'Devi inserire l\'orario di uscita effettivo per poter salvare il turno.', variant: 'destructive' });
            return;
        }

        if (editShiftTimes.uscita === '23:59') {
            toast({ title: 'Orario di uscita non valido', description: '23:59 è l\'orario di blocco automatico di mezzanotte. Inserisci l\'orario effettivo in cui l\'operatore ha terminato il turno.', variant: 'destructive' });
            return;
        }
    
        if ((editShiftTimes.pausa && !editShiftTimes.fine_pausa) || (!editShiftTimes.pausa && editShiftTimes.fine_pausa)) {
             toast({ title: 'Pausa incompleta', description: 'Devi inserire sia l\'inizio che la fine della pausa.', variant: 'destructive' });
             return;
        }

        if (editShiftTimes.pausa && editShiftTimes.fine_pausa && editShiftTimes.uscita) {
            const shiftDate = editingShift!.events[0].timestamp.toDate();
            const pausaErr = validatePauseWithinShift(
                editShiftTimes.entrata, editShiftTimes.uscita,
                editShiftTimes.pausa, editShiftTimes.fine_pausa,
                shiftDate
            );
            if (pausaErr) {
                toast({ title: 'Pausa non valida', description: pausaErr, variant: 'destructive' });
                return;
            }
        }
    
        const batch = writeBatch(firestore);
        const timbratureCollectionRef = collection(firestore, `app-users/${operator.id}/timbrature`);
        const shiftDate = editingShift.events[0].timestamp.toDate();
        
        const shiftId = editingShift.id;
    
        const createTimestamp = (time: string): Timestamp | null => {
            if (!time) return null;
            const [hours, minutes] = time.split(':').map(Number);
            if (isNaN(hours) || isNaN(minutes)) return null;
            return Timestamp.fromDate(set(shiftDate, { hours, minutes, seconds: 0, milliseconds: 0 }));
        };
        
        const newEventData: Partial<Record<Timbratura['type'], { timestamp: Timestamp, id?: string }>> = {};
        for (const type of ['entrata', 'uscita', 'pausa', 'fine_pausa'] as const) {
            const time = editShiftTimes[type];
            if (time) {
                const timestamp = createTimestamp(time);
                if (!timestamp) {
                    toast({ title: 'Orario non valido', description: `L'orario per '${type}' non è valido.`, variant: 'destructive' });
                    return;
                }
                const existingEvent = editingShift.events.find(e => e.type === type);
                newEventData[type] = { timestamp, id: existingEvent?.id };
            }
        }
        
        let newEventsForState: Timbratura[] = [...editingShift.events];
    
        const makeupDayValue = editMakeupDay || null;
        const wasPreviouslyApproved = Boolean(
            editingShift.wasApprovedOnce ||
            editingShift.isReapproval ||
            editingShift.status === 'confermato' ||
            editingShift.events.some(e => e.status === 'confermata' || e.wasApprovedOnce)
        );

        for (const type of ['entrata', 'uscita', 'pausa', 'fine_pausa'] as const) {
            const existingEventsOfType = editingShift.events.filter(e => e.type === type);
            const existingEvent = existingEventsOfType.length > 0 ? existingEventsOfType[0] : undefined;
            const extraEventsToDelete = existingEventsOfType.slice(1);
            
            const newEventDetails = newEventData[type];
    
            const updatePayload: any = { 
                viewedByOperator: false, 
                shiftId: shiftId,
                status: 'sospesa',
                makeupOfDay: makeupDayValue,
                isAuto: false,
                suggestedTime: null,
                wasApprovedOnce: wasPreviouslyApproved ? true : Boolean((existingEvent as any)?.wasApprovedOnce),
            };
            if (type === 'entrata') {
                updatePayload.ignoreContractualStart = editIgnoreContractual;
                updatePayload.manualReferenceStart = (editUseManualReference && editManualReferenceStart.trim()) ? editManualReferenceStart.trim() : null;
                updatePayload.manualReferenceEnd = (editUseManualReference && editManualReferenceEnd.trim()) ? editManualReferenceEnd.trim() : null;
            }
            if (type === 'uscita') {
                updatePayload.manualReferenceEnd = (editUseManualReference && editManualReferenceEnd.trim()) ? editManualReferenceEnd.trim() : null;
            }

            if (newEventDetails && existingEvent) { 
                const oldTimeStr = existingEvent.timestamp?.toDate ? format(existingEvent.timestamp.toDate(), 'HH:mm') : null;
                const newTimeStr = format(newEventDetails.timestamp.toDate(), 'HH:mm');
                const wasModified = Boolean((oldTimeStr && oldTimeStr !== newTimeStr) || existingEvent.isAuto);
                if (wasModified) {
                    updatePayload.isRectified = true;
                    if (oldTimeStr && !existingEvent.originalTime) {
                        updatePayload.originalTime = oldTimeStr;
                    }
                } else {
                    updatePayload.isRectified = Boolean(existingEvent.isRectified);
                }
                updatePayload.timestamp = newEventDetails.timestamp;
                const docRef = doc(timbratureCollectionRef, existingEvent.id);
                batch.update(docRef, updatePayload);
                newEventsForState = newEventsForState.map(e => e.id === existingEvent.id ? { ...e, ...updatePayload, timestamp: newEventDetails.timestamp } : e);
    
            } else if (newEventDetails && !existingEvent) { 
                 const newDocRef = doc(timbratureCollectionRef);
                 const newEventPayload: Omit<Timbratura, 'id'> = {
                    userId: operator.id,
                    type: type,
                    timestamp: newEventDetails.timestamp,
                    ...updatePayload,
                    isRectified: (type === 'entrata' || type === 'uscita'),
                    isOvertime: editingShift.isOvertime,
                    isAuto: false,
                };
                batch.set(newDocRef, newEventPayload);
                newEventsForState.push({ ...newEventPayload, id: newDocRef.id });
    
            } else if (!newEventDetails && existingEvent) { 
                const docRef = doc(timbratureCollectionRef, existingEvent.id);
                batch.delete(docRef);
                newEventsForState = newEventsForState.filter(e => e.id !== existingEvent.id);
            }

            // Automatically delete any duplicate events of the same type
            extraEventsToDelete.forEach(extra => {
                const docRef = doc(timbratureCollectionRef, extra.id);
                batch.delete(docRef);
                newEventsForState = newEventsForState.filter(e => e.id !== extra.id);
            });
        }
        
        await batch.commit().then(() => {
            toast({ title: 'Successo', description: 'Turno aggiornato con successo. Il turno è ora in attesa di approvazione.' });
            setIsEditShiftOpen(false);
            setEditingShift(null);
            
            if (detailShift) {
                const newProcessedShift = processShift(newEventsForState, new Set());
                if (newProcessedShift) {
                  setDetailShift(prev => prev ? ({ ...prev, ...newProcessedShift, events: newEventsForState, status: 'in_sospeso', wasApprovedOnce: wasPreviouslyApproved, isReapproval: wasPreviouslyApproved }) : null);
                } else {
                  setIsDetailOpen(false);
                }
            }
            
        }).catch(err => {
            console.error(err);
            toast({ title: 'Errore', description: 'Impossibile aggiornare il turno.', variant: 'destructive' });
        });
    };
    
    const handleConfirmDeleteTimbratura = async () => {
        if (!firestore || !deletingTimbratura || !operator) return;
        const docRef = doc(firestore, `app-users/${operator.id}/timbrature`, deletingTimbratura.id);
        await deleteDoc(docRef).then(() => {
            toast({ title: 'Successo', description: 'Timbratura eliminata.' });
            setIsDeleteTimbraturaDialogOpen(false);
            setDeletingTimbratura(null);
            setIsDetailOpen(false); 
        }).catch(err => {
            toast({ title: 'Errore', description: 'Impossibile eliminare la timbratura.', variant: 'destructive' });
        });
    };

    const handleOpenDetailDialog = async (item: CombinedShiftHistoryItem) => {
        if (!firestore || !operatorId) return;
        if (item.itemType === 'regular') {
            const shift = item as Shift;
            const shiftId = shift.id;
            const shiftDate = shift.events[0]?.timestamp.toDate();
            if (!shiftDate) {
                 setDetailShift(shift);
                 setIsDetailOpen(true);
                 return;
            }

            if (shiftId.startsWith('legacy-')) {
                 setDetailShift(shift);
                 setIsDetailOpen(true);
                 return;
            }
    
            const baseShiftId = shiftId.replace(/-\d+$/, '');
            const timbratureQuery = query(
                collection(firestore, `app-users/${operatorId}/timbrature`),
                where('shiftId', '==', baseShiftId)
            );
    
            try {
                const dayEventsSnapshot = await getDocs(timbratureQuery);
                const shiftEvents = dayEventsSnapshot.docs.map(d => ({ id: d.id, ...d.data() } as Timbratura));
               
                if(shiftEvents.length > 0) {
                    const splitShifts = splitEventsIntoShifts(shiftEvents);
                    const clickedStartTime = shift.events[0]?.timestamp.toMillis();
                    const matchedShift = splitShifts.find(s => s[0]?.timestamp.toMillis() === clickedStartTime) || splitShifts[0];
                    const processedShift = processShift(matchedShift, new Set());
                    if (processedShift) {
                        setDetailShift({ ...shift, ...processedShift, events: matchedShift });
                    } else {
                        setDetailShift(shift);
                    }
                } else {
                    setDetailShift(shift);
                }
            } catch (error) {
                console.error("Error fetching shift details:", error);
                toast({ title: "Errore", description: "Impossibile caricare i dettagli del turno.", variant: "destructive" });
                setDetailShift(shift);
            }
    
            setIsDetailOpen(true);
        } else if (item.itemType === 'overtime') {
            setDetailOvertimeShift(item as StraordinarioShift);
            setIsDetailOvertimeOpen(true);
        }
    };
    
    const getContractualHoursForShift = (shift: Shift | null): number => {
        if (!shift || !operator?.workSchedule) return 0;
        
        const clockInEvent = shift.events.find(e => e.type === 'entrata');
        if(!clockInEvent) return 0;

        const makeupDayString = clockInEvent.makeupOfDay;
        const shiftDate = clockInEvent.timestamp.toDate();
        const dayToUseDate = makeupDayString ? parse(makeupDayString, 'yyyy-MM-dd', new Date()) : shiftDate;
        const dayToUse = dayIndexToName[getDayFns(dayToUseDate)];

        return operator.workSchedule[dayToUse]?.totalHours || 0;
    };
    
    
    const validateShiftBeforeApproval = (shift: Shift): string | null => {
        const entryEvent = shift.events.find(e => e.type === 'entrata');
        const exitEvent = shift.events.find(e => e.type === 'uscita');

        if (!entryEvent) {
            return "Orario di entrata mancante. Inserisci l'orario di entrata tramite 'Modifica' prima di approvare il turno.";
        }

        if (!exitEvent) {
            if (isSameDay(entryEvent.timestamp.toDate(), new Date())) {
                return "Non puoi approvare un turno ancora in corso (manca l'orario di uscita).";
            }
            return "Orario di uscita mancante. Devi prima inserire l'orario di uscita tramite 'Modifica' prima di poter approvare il turno.";
        }

        if (exitEvent.status === 'sospesa' && exitEvent.suggestedTime) {
            return `L'operatore ha suggerito l'orario di uscita (${exitEvent.suggestedTime}). Clicca su "Applica" accanto alla timbratura oppure correggi l'orario di uscita tramite "Modifica" prima di approvare il turno.`;
        }

        if (entryEvent.status === 'sospesa' && entryEvent.suggestedTime) {
            return `L'operatore ha suggerito l'orario di entrata (${entryEvent.suggestedTime}). Clicca su "Applica" accanto alla timbratura oppure correggi l'orario di entrata tramite "Modifica" prima di approvare il turno.`;
        }

        const exitTimeStr = format(exitEvent.timestamp.toDate(), 'HH:mm');
        if (exitEvent.isAuto === true || exitTimeStr === '23:59') {
            return "Il turno si è fermato automaticamente a mezzanotte (23:59) per mancata timbratura di uscita. Devi prima correggere l'orario di uscita (tramite il tasto 'Modifica' o applicando la rettifica dell'operatore) prima di poter approvare il turno.";
        }

        if (entryEvent.isAuto === true && !entryEvent.isRectified && entryEvent.rectificationStatus !== 'approvata') {
            return "L'orario di entrata non è ancora stato rettificato. Correggilo tramite 'Modifica' prima di approvare il turno.";
        }

        return null;
    };

    const handleApprovalProcess = (shift: Shift) => {
        if (!operator || !shift.events[0]) return;

        const validationError = validateShiftBeforeApproval(shift);
        if (validationError) {
            toast({ title: 'Impossibile approvare il turno', description: validationError, variant: 'destructive' });
            return;
        }

        const hasBreak = shift.events.some(e => e.type === 'pausa');
        
        const clockInEvent = shift.events.find(e => e.type === 'entrata');
        const dayToUseDate = clockInEvent?.makeupOfDay ? parse(clockInEvent.makeupOfDay, 'yyyy-MM-dd', new Date()) : shift.date;
        const dayToUse = dayIndexToName[getDayFns(dayToUseDate)];
        const dailySchedule = operator.workSchedule[dayToUse];
        const mandatoryBreakMinutes = dailySchedule?.breakMinutes || 0;

        if (!hasBreak && mandatoryBreakMinutes > 0) {
            setShiftForBreak(shift);
            setIsMissingBreakConfirmOpen(true);
        } else {
            handleOpenApproveDialog(shift, false, undefined, shift.ignoreContractualStart || false);
        }
    };
    
    const handleApproveWithoutBreak = () => {
        if (shiftForBreak) {
            handleOpenApproveDialog(shiftForBreak, false, undefined, shiftForBreak.ignoreContractualStart || false);
        }
        setIsMissingBreakConfirmOpen(false);
        setShiftForBreak(null);
    };

    const handleOpenAddBreakDialog = () => {
        if (shiftForBreak) {
            setBreakTimes({ start: '', end: '' });
            setIsAddBreakDialogOpen(true);
            setIsMissingBreakConfirmOpen(false);
        }
    };

    const handleAddBreakAndReload = async () => {
        if (!shiftForBreak || !firestore || !operator || !breakTimes.start || !breakTimes.end || isProcessingApprove) return;
        setIsProcessingApprove(true);
    
        const batch = writeBatch(firestore);
        const timbratureRef = collection(firestore, `app-users/${operator.id}/timbrature`);
        
        const shiftId = shiftForBreak.id;

        if (!shiftId) {
            toast({ title: 'Errore', description: 'Impossibile associare la pausa al turno. ID del turno non trovato.', variant: 'destructive' });
            return;
        }

        const shiftDate = shiftForBreak.events[0].timestamp.toDate();

        // Validate pause is within entry-exit window
        const entryEvent = shiftForBreak.events.find(e => e.type === 'entrata');
        const exitEvent  = shiftForBreak.events.find(e => e.type === 'uscita');
        if (entryEvent) {
            const entryTime = format(entryEvent.timestamp.toDate(), 'HH:mm');
            const exitTime  = exitEvent ? format(exitEvent.timestamp.toDate(), 'HH:mm') : '';
            const pausaErr  = validatePauseWithinShift(entryTime, exitTime, breakTimes.start, breakTimes.end, shiftDate);
            if (pausaErr) {
                toast({ title: 'Pausa non valida', description: pausaErr, variant: 'destructive' });
                setIsProcessingApprove(false);
                return;
            }
        }
    
        const createTimestamp = (time: string): Timestamp => {
            const [hours, minutes] = time.split(':').map(Number);
            return Timestamp.fromDate(set(shiftDate, { hours, minutes, seconds: 0, milliseconds: 0 }));
        };
    
        const breakStartRef = doc(timbratureRef);
        const breakStartData: Omit<Timbratura, 'id'> = {
            userId: operator.id, type: 'pausa', timestamp: createTimestamp(breakTimes.start),
            status: 'confermata', viewedByOperator: false, shiftId, isAuto: true
        };
        batch.set(breakStartRef, breakStartData);
    
        const breakEndRef = doc(timbratureRef);
        const breakEndData: Omit<Timbratura, 'id'> = {
            userId: operator.id, type: 'fine_pausa', timestamp: createTimestamp(breakTimes.end),
            status: 'confermata', viewedByOperator: false, shiftId, isAuto: true
        };
        batch.set(breakEndRef, breakEndData);
    
        try {
            await batch.commit();
            toast({ title: 'Pausa Aggiunta', description: 'La pausa è stata aggiunta. Puoi approvare il turno.' });
            
            const updatedEvents = [
                ...shiftForBreak.events,
                { ...breakStartData, id: breakStartRef.id } as Timbratura,
                { ...breakEndData, id: breakEndRef.id } as Timbratura
            ].sort((a, b) => a.timestamp.toMillis() - b.timestamp.toMillis());
    
            setDetailShift(prev => prev ? ({ ...prev, events: updatedEvents }) : null);
    
        } catch (error) {
            toast({ title: 'Errore', description: 'Impossibile aggiungere la pausa.', variant: 'destructive' });
        } finally {
            setIsAddBreakDialogOpen(false);
            setShiftForBreak(null);
            setBreakTimes({ start: '', end: '' });
            setIsProcessingApprove(false);
        }
    };


    const buildManualEventsForCalc = (
        events: Timbratura[],
        useManual: boolean,
        manualStart?: string,
        manualEnd?: string,
        manualBreak?: ManualBreak,
        shiftDate?: Date
    ): Timbratura[] => {
        const validStart = useManual && manualStart && /^\d{1,2}:\d{2}$/.test(manualStart.trim()) ? manualStart.trim() : null;
        const validEnd = useManual && manualEnd && /^\d{1,2}:\d{2}$/.test(manualEnd.trim()) ? manualEnd.trim() : null;

        const cloned: Timbratura[] = events.map(e => {
            if (e.type === 'entrata') {
                return { ...e, manualReferenceStart: validStart, manualReferenceEnd: validEnd };
            }
            if (e.type === 'uscita') {
                return { ...e, manualReferenceEnd: validEnd };
            }
            return { ...e };
        });

        if (manualBreak && manualBreak.start && manualBreak.end && shiftDate) {
            const createTimestamp = (time: string): Timestamp => {
                const [h, m] = time.split(':').map(Number);
                return Timestamp.fromDate(set(shiftDate, { hours: h, minutes: m, seconds: 0, milliseconds: 0 }));
            };
            cloned.push(
                { id: 'manual-pausa', userId: operator?.id || '', type: 'pausa', timestamp: createTimestamp(manualBreak.start), status: 'sospesa', viewedByOperator: false },
                { id: 'manual-fine-pausa', userId: operator?.id || '', type: 'fine_pausa', timestamp: createTimestamp(manualBreak.end), status: 'sospesa', viewedByOperator: false }
            );
        }

        return cloned;
    };

    const getOvertimeEventsWithManualRef = (overtimeShift: StraordinarioShift): Timbratura[] => {
        return overtimeShift.events.map(e => ({
            ...e,
            id: `${overtimeShift.id}-${e.type}`,
            userId: operator?.id || '',
            status: 'confermata' as const,
            viewedByOperator: true,
            suggestedTime: e.suggestedTime ?? undefined,
            rectificationStatus: (e.rectificationStatus as Timbratura['rectificationStatus']) ?? null,
            manualReferenceStart: e.type === 'entrata' ? (overtimeShift.manualReferenceStart || e.manualReferenceStart || null) : null,
            manualReferenceEnd: (e.type === 'entrata' || e.type === 'uscita') ? (overtimeShift.manualReferenceEnd || e.manualReferenceEnd || null) : null,
        }));
    };

    const handleSaveInlineManualRef = async (resetToAuto: boolean = false) => {
        if (!firestore || !operator || !inlineManualRef) return;
        setIsSavingInlineManualRef(true);
        try {
            const startVal = resetToAuto ? null : (inlineManualRef.start && /^\d{1,2}:\d{2}$/.test(inlineManualRef.start.trim()) ? inlineManualRef.start.trim() : null);
            const endVal = resetToAuto ? null : (inlineManualRef.end && /^\d{1,2}:\d{2}$/.test(inlineManualRef.end.trim()) ? inlineManualRef.end.trim() : null);

            if (!inlineManualRef.isOvertime && detailShift && detailShift.id === inlineManualRef.shiftId) {
                const clockInEvent = detailShift.events.find(e => e.type === 'entrata');
                const clockOutEvent = detailShift.events.find(e => e.type === 'uscita');
                if (!clockInEvent) return;

                const updatedEvents = detailShift.events.map(e => {
                    if (e.type === 'entrata') {
                        return { ...e, manualReferenceStart: startVal, manualReferenceEnd: endVal };
                    }
                    if (e.type === 'uscita') {
                        return { ...e, manualReferenceEnd: endVal };
                    }
                    return e;
                });

                const dayToUseDate = clockInEvent.makeupOfDay ? parse(clockInEvent.makeupOfDay, 'yyyy-MM-dd', new Date()) : detailShift.date;
                const schedule = getScheduleForDate(operator, dayToUseDate);
                const recalc = calculateHours({ date: detailShift.date, events: updatedEvents }, schedule, detailShift.ignoreContractualStart, operator, true);

                const batch = writeBatch(firestore);
                const clockInRef = doc(firestore, `app-users/${operator.id}/timbrature`, clockInEvent.id);
                const clockInPatch: Record<string, any> = {
                    manualReferenceStart: startVal,
                    manualReferenceEnd: endVal,
                };
                if (detailShift.status === 'confermato') {
                    clockInPatch.approvedOrdinaryHours = recalc.ordinary;
                    clockInPatch.approvedOvertimeHours = recalc.overtime;
                }
                batch.update(clockInRef, clockInPatch);

                if (clockOutEvent) {
                    const clockOutRef = doc(firestore, `app-users/${operator.id}/timbrature`, clockOutEvent.id);
                    batch.update(clockOutRef, { manualReferenceEnd: endVal });
                }

                await batch.commit();

                const finalEvents = updatedEvents.map(e =>
                    e.type === 'entrata' && detailShift.status === 'confermato'
                        ? { ...e, approvedOrdinaryHours: recalc.ordinary, approvedOvertimeHours: recalc.overtime }
                        : e
                );
                const processed = processShift(finalEvents, new Set());
                if (processed) {
                    setDetailShift({ ...detailShift, ...processed, events: finalEvents });
                }
                toast({
                    title: resetToAuto ? 'Orari di riferimento ripristinati' : 'Orari di riferimento manuali salvati',
                    description: resetToAuto
                        ? 'Ripristinato il calcolo automatico con regola :00 / :30.'
                        : `Calcolo aggiornato (${startVal || 'auto'} → ${endVal || 'auto'}): ${recalc.ordinary}h ordinarie${recalc.overtime > 0 ? `, ${recalc.overtime}h straordinarie` : ''}.`,
                });
            } else if (inlineManualRef.isOvertime && detailOvertimeShift && detailOvertimeShift.id === inlineManualRef.shiftId) {
                const updatedShift: StraordinarioShift = {
                    ...detailOvertimeShift,
                    manualReferenceStart: startVal,
                    manualReferenceEnd: endVal,
                };
                const recalcOvertime = calculatePureOvertime(updatedShift, operator);
                const shiftRef = doc(firestore, `app-users/${operator.id}/straordinari`, detailOvertimeShift.id);
                const patch: Record<string, any> = {
                    manualReferenceStart: startVal,
                    manualReferenceEnd: endVal,
                };
                if (detailOvertimeShift.status === 'approvato') {
                    patch.approvedHours = recalcOvertime;
                    updatedShift.approvedHours = recalcOvertime;
                }
                await updateDoc(shiftRef, patch);
                setDetailOvertimeShift(updatedShift);
                toast({
                    title: resetToAuto ? 'Orari di riferimento ripristinati' : 'Orari di riferimento manuali salvati',
                    description: resetToAuto
                        ? 'Ripristinato il calcolo automatico straordinario.'
                        : `Straordinario ricalcolato (${startVal || 'auto'} → ${endVal || 'auto'}): ${recalcOvertime}h.`,
                });
            }
            setInlineManualRef(null);
        } catch (err) {
            console.error('Errore salvataggio orari di riferimento manuali:', err);
            toast({ title: 'Errore', description: 'Impossibile salvare gli orari di riferimento manuali.', variant: 'destructive' });
        } finally {
            setIsSavingInlineManualRef(false);
        }
    };

    const handleOpenApproveDialog = (shift: Shift | StraordinarioShift, isOvertimeShift: boolean, manualBreak?: ManualBreak, ignoreContractualStart: boolean = false) => {
        if (!operator) return;
    
        let ordinary = 0, overtime = 0, leave = 0;
        let makeupOfDay = '';
        let useManualReferenceTimes = false;
        let manualReferenceStart = '';
        let manualReferenceEnd = '';
    
        if (isOvertimeShift) {
            const overtimeShift = shift as StraordinarioShift;
            const entryEv = overtimeShift.events.find(e => e.type === 'entrata');
            const exitEv = overtimeShift.events.find(e => e.type === 'uscita');
            const savedStart = overtimeShift.manualReferenceStart || entryEv?.manualReferenceStart || '';
            const savedEnd = overtimeShift.manualReferenceEnd || entryEv?.manualReferenceEnd || exitEv?.manualReferenceEnd || '';
            useManualReferenceTimes = Boolean(savedStart || savedEnd);
            manualReferenceStart = savedStart || (entryEv ? format(entryEv.timestamp.toDate(), 'HH:mm') : '');
            manualReferenceEnd = savedEnd || (exitEv ? format(exitEv.timestamp.toDate(), 'HH:mm') : '');
            overtime = calculatePureOvertime({
                ...overtimeShift,
                manualReferenceStart: useManualReferenceTimes ? manualReferenceStart : null,
                manualReferenceEnd: useManualReferenceTimes ? manualReferenceEnd : null,
            }, operator, manualBreak);
        } else {
            const regularShift = shift as Shift;
            makeupOfDay = regularShift.makeupOfDay || '';
            const clockInEvent = regularShift.events.find(e => e.type === 'entrata');
            const clockOutEvent = regularShift.events.find(e => e.type === 'uscita');
            const dayToUseDate = clockInEvent?.makeupOfDay ? parse(clockInEvent.makeupOfDay, 'yyyy-MM-dd', new Date()) : regularShift.date;
            const schedule = getScheduleForDate(operator, dayToUseDate);

            const savedStart = clockInEvent?.manualReferenceStart || '';
            const savedEnd = clockInEvent?.manualReferenceEnd || clockOutEvent?.manualReferenceEnd || '';
            useManualReferenceTimes = Boolean(savedStart || savedEnd);
            manualReferenceStart = savedStart || (clockInEvent ? format(clockInEvent.timestamp.toDate(), 'HH:mm') : '');
            manualReferenceEnd = savedEnd || (clockOutEvent ? format(clockOutEvent.timestamp.toDate(), 'HH:mm') : '');

            const eventsForCalc = buildManualEventsForCalc(
                regularShift.events,
                useManualReferenceTimes,
                manualReferenceStart,
                manualReferenceEnd,
                manualBreak,
                regularShift.date
            );

            const hoursResult = calculateHours({ date: regularShift.date, events: eventsForCalc }, schedule, ignoreContractualStart, operator, true);
            ordinary = hoursResult.ordinary;
            overtime = hoursResult.overtime;
            leave = hoursResult.leave;
        }
    
        const isPreviouslyApproved = Boolean(
            (shift as any).isReapproval ||
            (shift as any).wasApprovedOnce ||
            shift.status === 'confermato' ||
            (isOvertimeShift && (shift as StraordinarioShift).status === 'approvato') ||
            (!isOvertimeShift && (shift as Shift).events?.some(e => e.status === 'confermata' || (e as any).wasApprovedOnce))
        );

        setApprovalContext({
            shift: shift,
            ordinaryHours: String(ordinary),
            overtimeHours: String(overtime),
            leaveHours: String(leave),
            manualBreak: manualBreak,
            createLeaveRequest: false, // Default to false
            createOvertimeRecovery: false, // Default to false
            isOvertimeShift: isOvertimeShift,
            ignoreContractualStart: ignoreContractualStart,
            makeupOfDay: makeupOfDay,
            useManualReferenceTimes: useManualReferenceTimes,
            manualReferenceStart: manualReferenceStart,
            manualReferenceEnd: manualReferenceEnd,
            isPreviouslyApproved: isPreviouslyApproved,
        });
        setIsApproveDialogOpen(true);
    };

    const recalculateApprovalContext = (nextContext: NonNullable<ApprovalContext>): NonNullable<ApprovalContext> => {
        if (!operator) return nextContext;
        if (nextContext.isOvertimeShift) {
            const overtimeShift = nextContext.shift as StraordinarioShift;
            const overtime = calculatePureOvertime({
                ...overtimeShift,
                manualReferenceStart: nextContext.useManualReferenceTimes ? nextContext.manualReferenceStart : null,
                manualReferenceEnd: nextContext.useManualReferenceTimes ? nextContext.manualReferenceEnd : null,
            }, operator, nextContext.manualBreak);
            return {
                ...nextContext,
                overtimeHours: String(overtime),
            };
        }

        const regularShift = nextContext.shift as Shift;
        const dayToUseDate = nextContext.makeupOfDay ? parse(nextContext.makeupOfDay, 'yyyy-MM-dd', new Date()) : regularShift.date;
        const schedule = getScheduleForDate(operator, dayToUseDate);
        const eventsForCalc = buildManualEventsForCalc(
            regularShift.events,
            nextContext.useManualReferenceTimes,
            nextContext.manualReferenceStart,
            nextContext.manualReferenceEnd,
            nextContext.manualBreak,
            regularShift.date
        );
        const hoursResult = calculateHours({ date: regularShift.date, events: eventsForCalc }, schedule, nextContext.ignoreContractualStart, operator, true);

        return {
            ...nextContext,
            ordinaryHours: String(hoursResult.ordinary),
            overtimeHours: String(hoursResult.overtime),
            leaveHours: String(hoursResult.leave),
        };
    };

    const handleApprovalContextChange = (field: keyof NonNullable<ApprovalContext>, value: any) => {
        setApprovalContext(prev => {
            if (!prev) return null;
            let newContext: NonNullable<ApprovalContext> = { ...prev, [field]: value };

            if (field === 'useManualReferenceTimes' && value === true) {
                const events = prev.shift.events;
                const entryEv = events.find(e => e.type === 'entrata');
                const exitEv = events.find(e => e.type === 'uscita');
                if (!newContext.manualReferenceStart && entryEv) {
                    newContext.manualReferenceStart = format(entryEv.timestamp.toDate(), 'HH:mm');
                }
                if (!newContext.manualReferenceEnd && exitEv) {
                    newContext.manualReferenceEnd = format(exitEv.timestamp.toDate(), 'HH:mm');
                }
            }

            if (
                field === 'ignoreContractualStart' ||
                field === 'makeupOfDay' ||
                field === 'useManualReferenceTimes' ||
                field === 'manualReferenceStart' ||
                field === 'manualReferenceEnd'
            ) {
                newContext = recalculateApprovalContext(newContext);
            }
            
            return newContext;
        });
    };
    
    const handleApproveUnlock = async (unlockRequest: UnlockRequest) => {
        if (!firestore || !operatorId) return;

        const dayToUnlock = unlockRequest.startDate.toDate();

        try {
            await runTransaction(firestore, async (transaction) => {
                const requestsQuery = query(
                    collection(firestore, `app-users/${operatorId}/requests`),
                    where('status', '==', 'approvato'),
                    where('type', 'in', ['ferie', 'malattia'])
                );
                const requestsSnapshot = await getDocs(requestsQuery);

                let leaveRequestToModify: {id: string, data: any} | null = null;
                requestsSnapshot.forEach(doc => {
                    const req = doc.data();
                    const startDate = req.startDate.toDate();
                    const endDate = req.endDate.toDate();
                    if (isSameDay(dayToUnlock, startDate) || isSameDay(dayToUnlock, endDate) || (dayToUnlock > startDate && dayToUnlock < endDate)) {
                        leaveRequestToModify = { id: doc.id, data: req };
                    }
                });

                if (leaveRequestToModify) {
                    const toModify = leaveRequestToModify as {id: string, data: any};
                    const leaveReqRef = doc(firestore, `app-users/${operatorId}/requests`, toModify.id);
                    const { startDate, endDate } = toModify.data;
                    
                    if (isSameDay(startDate.toDate(), endDate.toDate())) {
                        transaction.delete(leaveReqRef);
                    } else if (isSameDay(dayToUnlock, startDate.toDate())) {
                        transaction.update(leaveReqRef, { startDate: Timestamp.fromDate(addDays(startDate.toDate(), 1)) });
                    } else if (isSameDay(dayToUnlock, endDate.toDate())) {
                        transaction.update(leaveReqRef, { endDate: Timestamp.fromDate(subDays(endDate.toDate(), 1)) });
                    } else {
                        transaction.update(leaveReqRef, { endDate: Timestamp.fromDate(subDays(dayToUnlock, 1)) });
                        const newRequestRef = doc(collection(firestore, `app-users/${operatorId}/requests`));
                        const { id, ...restOfRequest } = toModify.data;
                        transaction.set(newRequestRef, {
                            ...restOfRequest,
                            startDate: Timestamp.fromDate(addDays(dayToUnlock, 1)),
                            endDate: endDate,
                            createdAt: serverTimestamp(),
                            viewedByOperator: false,
                        });
                    }
                }
                
                const unlockRequestRef = doc(firestore, `app-users/${operatorId}/requests`, unlockRequest.id);
                transaction.update(unlockRequestRef, { status: 'approvato', viewedByOperator: false });
            });
            toast({ title: 'Successo', description: "Sblocco approvato. L'operatore ora può timbrare." });
        } catch (error) {
            console.error("Error in transaction:", error);
        }
    };

    // --- FINE MESE HANDLERS ---
    
    const handleMonthChange = (action: 'prev' | 'next' | 'current') => {
        if (action === 'current') {
            setCurrentMonth(new Date());
        } else {
            const offset = action === 'next' ? 1 : -1;
            setCurrentMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + offset, 1));
        }
    };
    
    const handleCleanMonth = async () => {
        if (!firestore || !operatorId || !currentMonth) return;
        setIsCleaning(true);

        const monthStart = startOfMonth(currentMonth);
        const monthEnd = endOfMonth(currentMonth);

        const batch = writeBatch(firestore);

        const timbratureQuery = query(collection(firestore, `app-users/${operatorId}/timbrature`), where('timestamp', '>=', monthStart), where('timestamp', '<=', monthEnd));
        const timbratureSnap = await getDocs(timbratureQuery);
        timbratureSnap.forEach(doc => batch.delete(doc.ref));

        const straordinariQuery = query(collection(firestore, `app-users/${operatorId}/straordinari`), where('date', '>=', monthStart), where('date', '<=', monthEnd));
        const straordinariSnap = await getDocs(straordinariQuery);
        straordinariSnap.forEach(doc => batch.delete(doc.ref));

        const requestsQuery = query(collection(firestore, `app-users/${operatorId}/requests`), where('startDate', '>=', monthStart), where('startDate', '<=', monthEnd));
        const requestsSnap = await getDocs(requestsQuery);
        requestsSnap.forEach(doc => batch.delete(doc.ref));
        
        const notesQuery = query(collection(firestore, `app-users/${operatorId}/daily-notes`), where('__name__', '>=', format(monthStart, 'yyyy-MM-dd')), where('__name__', '<=', format(monthEnd, 'yyyy-MM-dd')));
        const notesSnap = await getDocs(notesQuery);
        notesSnap.forEach(doc => batch.delete(doc.ref));

        const monthId = format(currentMonth, 'yyyy-MM');
        const overrideDocRef = doc(firestore, `app-users/${operatorId}/monthly-overrides`, monthId);
        batch.delete(overrideDocRef);

        try {
            await batch.commit();
            toast({ title: "Successo!", description: `I dati di ${format(currentMonth, 'MMMM yyyy', { locale: it })} sono stati eliminati.` });
        } catch (error) {
            console.error("Errore pulizia mese:", error);
            toast({ title: "Errore", description: "Impossibile completare la pulizia del mese.", variant: "destructive" });
        } finally {
            setIsCleaning(false);
            setIsCleanConfirmOpen(false);
        }
    };
    
    const handleOpenPrintPreview = () => {
        if (!currentMonth) return;
        const monthString = format(currentMonth, 'yyyy-MM');
        const queryParams = new URLSearchParams({ month: monthString, autoPrint: 'true' });
        window.open(`/dashboard/operators/${operatorId}/end-of-month/print?${queryParams.toString()}`, '_blank');
    };

    const handleDownloadPdf = async () => {
        if (!operator || !currentMonth || !monthlySummary) return;
        setIsDownloading(true);
        try {
            const result = await generateDetailedOperatorPdf(
                currentMonth,
                operator,
                monthlySummary,
                dailyDetails,
                {}, // visibility
                {}  // overrides
            );
            if (result) {
                const a = document.createElement('a');
                a.href = URL.createObjectURL(result.blob);
                a.download = result.fileName;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(a.href);
            }
            toast({ title: 'Download completato', description: `Report scaricato correttamente.` });
        } catch (error) {
            console.error("Error downloading PDF:", error);
            toast({ title: 'Errore durante il download', variant: 'destructive' });
        } finally {
            setIsDownloading(false);
        }
    };
    

    const handleAddRequest = async () => {
        if (!firestore || !operatorId || !addRequestContext) return;

        const { date, type, hours, reason } = addRequestContext;

        const newRequestData: any = {
            userId: operatorId,
            type: type,
            status: 'approvato',
            startDate: Timestamp.fromDate(startOfDay(date)),
            endDate: Timestamp.fromDate(startOfDay(date)),
            reason: reason || "",
            createdAt: serverTimestamp(),
            viewedByOperator: false,
        };

        if (type === 'permesso') {
            if (!hours || parseFloat(hours) <= 0) {
                toast({ title: 'Ore mancanti', description: 'Per un permesso, le ore sono obbligatorie.', variant: 'destructive'});
                return;
            }
            newRequestData.hours = parseFloat(hours);
            const rate = operator?.hourlyRate || 0;
            newRequestData.dailyCosts = { [format(date, 'yyyy-MM-dd')]: parseFloat(hours) * rate };
        } else if (type === 'ferie') {
            const dayName = dayIndexToName[getDayFns(date)];
            const schedHours = operator?.workSchedule?.[dayName]?.totalHours || 8;
            newRequestData.dailyCosts = { [format(date, 'yyyy-MM-dd')]: schedHours * (operator?.hourlyRate || 0) };
        } else if (type === 'malattia') {
            const cost = 8 * (operator?.sickLeaveRate || operator?.hourlyRate || 0);
            newRequestData.dailyCosts = { [format(date, 'yyyy-MM-dd')]: cost };
        } else if (type === 'anticipo') {
            const amountVal = parseFloat((addRequestContext as any).amount || hours || '0');
            newRequestData.amount = amountVal;
            newRequestData.dailyCosts = { [format(date, 'yyyy-MM-dd')]: amountVal };
            newRequestData.reason = reason || 'Anticipo stipendio erogato';
        }

        try {
            await addDoc(collection(firestore, `app-users/${operatorId}/requests`), newRequestData);
            toast({ title: 'Successo', description: 'Richiesta aggiunta e approvata.'});
        } catch (error) {
            console.error("Error adding request:", error);
            toast({ title: 'Errore', description: 'Impossibile aggiungere la richiesta.', variant: 'destructive'});
        } finally {
            setAddRequestContext(null);
        }
    };
    
    const handleDeleteRequest = async (requestId?: string) => {
        const idToDelete = requestId || requestToDelete?.id;
        if (!firestore || !operatorId || !idToDelete) return;
        const reqObj = (allRequests || []).find(r => r.id === idToDelete) || requestToDelete;
        if (reqObj?.type === 'festivita' || idToDelete.startsWith('festivita_')) {
            const dStr = reqObj?.startDate?.toDate ? format(reqObj.startDate.toDate(), 'yyyy-MM-dd') : idToDelete.replace('festivita_', '');
            const autoDocId = `festivita_${dStr}`;
            ensuredHolidaysRef.current.add(autoDocId);
            if (typeof window !== 'undefined') {
                localStorage.setItem(`deleted_${operatorId}_${autoDocId}`, 'true');
            }
        }
        if (reqObj?.type === 'assenza' || idToDelete.startsWith('assenza_')) {
            const dStr = reqObj?.startDate?.toDate ? format(reqObj.startDate.toDate(), 'yyyy-MM-dd') : idToDelete.replace('assenza_', '');
            const autoDocId = `assenza_${dStr}`;
            ensuredAbsencesRef.current.add(autoDocId);
            if (typeof window !== 'undefined') {
                localStorage.setItem(`deleted_${operatorId}_${autoDocId}`, 'true');
            }
        }
        const requestRef = doc(firestore, `app-users/${operatorId}/requests`, idToDelete);
        try {
            await deleteDoc(requestRef);
            if (reqObj?.balanceDeducted) {
                const restoreFerie = Number(reqObj.deductedFerieHours) || 0;
                const restorePermessi = Number(reqObj.deductedPermessiHours) || 0;
                if (restoreFerie > 0 || restorePermessi > 0) {
                    await adjustOperatorLeaveBalance(firestore, operatorId, {
                        ferieHours: restoreFerie,
                        permessiHours: restorePermessi
                    });
                }
            }
            toast({ title: 'Voce eliminata', description: 'La richiesta è stata rimossa con successo.' });
        } catch (error) {
            console.error('Error deleting request:', error);
            toast({ title: 'Errore', description: 'Impossibile eliminare la richiesta.', variant: 'destructive' });
        } finally {
            setRequestToDelete(null);
            setSelectedRequestIds(prev => {
                if (!prev.has(idToDelete)) return prev;
                const next = new Set(prev);
                next.delete(idToDelete);
                return next;
            });
        }
    };

    const handleBatchDeleteRequests = async () => {
        if (!firestore || !operatorId || selectedRequestIds.size === 0) return;
        try {
            const batch = writeBatch(firestore);
            selectedRequestIds.forEach(reqId => {
                const reqObj = (allRequests || []).find(r => r.id === reqId);
                if (reqObj?.type === 'festivita' || reqId.startsWith('festivita_')) {
                    const dStr = reqObj?.startDate?.toDate ? format(reqObj.startDate.toDate(), 'yyyy-MM-dd') : reqId.replace('festivita_', '');
                    const autoDocId = `festivita_${dStr}`;
                    ensuredHolidaysRef.current.add(autoDocId);
                    if (typeof window !== 'undefined') {
                        localStorage.setItem(`deleted_${operatorId}_${autoDocId}`, 'true');
                    }
                }
                const docRef = doc(firestore, `app-users/${operatorId}/requests`, reqId);
                batch.delete(docRef);
            });
            await batch.commit();
            toast({ title: 'Voci eliminate', description: `${selectedRequestIds.size} richieste eliminate con successo.` });
            setSelectedRequestIds(new Set());
        } catch (error) {
            console.error('Error batch deleting requests:', error);
            toast({ title: 'Errore', description: 'Impossibile eliminare le richieste selezionate.', variant: 'destructive' });
        }
    };

    const handleEditNoteClick = (detail: DailyDetail) => {
        let defaultText = '';
        if (!detail.shift && !detail.note) {
            const defaultTexts: Record<string, string> = {
                mancata_timbratura: 'Assenza',
                ferie: 'Giorno di Ferie',
                malattia: 'Giorno di Malattia',
                festa: 'Giorno Festivo',
                riposo: 'Giorno di Riposo'
            };
            defaultText = defaultTexts[detail.status] || '';
        }
        const currentNote = detail.note?.note || defaultText;
        setEditingNote({ date: detail.date, currentNote });
        setNoteContent(currentNote);
    };

    const formatFullRate = (rate?: number) => {
        if (typeof rate !== 'number') return '0,00';
        return rate.toLocaleString('it-IT', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 4,
        });
    };



    const formatMinutes = (minutes: number) => {
        if (isNaN(minutes) || minutes < 0) return '00:00';
        const h = Math.floor(minutes / 60);
        const m = Math.round(minutes % 60);
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
    };

    const handleAddManualShift = async () => {
        const datesToProcess = isMultiSelect ? multipleShiftDates : (newShiftDate ? [newShiftDate] : []);

        if (datesToProcess.length === 0) {
            toast({ title: 'Dati mancanti', description: 'Seleziona almeno una data.', variant: 'destructive'});
            return;
        }

        // Basic time validation (on time strings)
        if (!newShiftTimes.entrata && newShiftTimes.uscita) {
            toast({ title: 'Dati mancanti', description: 'L\'orario di entrata è obbligatorio se inserisci un\'uscita.', variant: 'destructive'});
            return;
        }
        if (!newShiftTimes.entrata && !newShiftTimes.uscita) {
            toast({ title: 'Dati mancanti', description: 'Devi inserire almeno un orario di entrata o uscita.', variant: 'destructive'});
            return;
        }

        const batch = writeBatch(firestore);
        const timbratureCollectionRef = collection(firestore, `app-users/${operatorId}/timbrature`);

        for (const processingDate of datesToProcess) {
            const dayName = dayIndexToName[getDayFns(processingDate)];
            const schedule = operator.workSchedule[dayName];
            
            // Check for contractual start if not ignored
            if (!newShiftIgnoreContractual && schedule?.startTime && newShiftTimes.entrata) {
                const [contractualHours, contractualMinutes] = schedule.startTime.split(':').map(Number);
                const contractualStart = set(processingDate, { hours: contractualHours, minutes: contractualMinutes, seconds: 0, milliseconds: 0 });
                
                const [entryHours, entryMinutes] = newShiftTimes.entrata.split(':').map(Number);
                const entryTime = set(processingDate, { hours: entryHours, minutes: entryMinutes, seconds: 0, milliseconds: 0 });

                const twoHoursBefore = new Date(contractualStart.getTime() - 120 * 60000);

                if (entryTime < twoHoursBefore) {
                    toast({ 
                        title: 'Orario non valido', 
                        description: `L'orario di entrata per il giorno ${format(processingDate, 'dd/MM')} è prima delle ${format(twoHoursBefore, 'HH:mm')}. Usa 'Ignora orario' per forzare.`, 
                        variant: 'destructive',
                    });
                    continue; // Skip this day instead of aborting the whole batch? Or abort? 
                    // Let's abort to be safe and let the user fix.
                }
            }

            const createTimestamp = (time: string): Timestamp => {
                const [hours, minutes] = time.split(':').map(Number);
                return Timestamp.fromDate(set(processingDate, { hours, minutes, seconds: 0, milliseconds: 0 }));
            };
            
            const isWorkDay = (schedule?.totalHours || 0) > 0 && !isPublicHoliday(processingDate);
            const isOvertime = !isWorkDay && !newShiftIsMakeup;
            
            const manualShiftId = doc(timbratureCollectionRef).id; 
        
            const events: { type: Timbratura['type'], time: string }[] = [
                { type: 'entrata', time: newShiftTimes.entrata },
            ];
            
            if (newShiftTimes.uscita) {
                events.push({ type: 'uscita', time: newShiftTimes.uscita });
            }
            if (newShiftTimes.pausa) {
                events.push({ type: 'pausa', time: newShiftTimes.pausa });
            }
            if (newShiftTimes.fine_pausa) {
                events.push({ type: 'fine_pausa', time: newShiftTimes.fine_pausa });
            }

            // Validate pause is within shift window before saving
            if (newShiftTimes.pausa && newShiftTimes.fine_pausa) {
                const pausaErr = validatePauseWithinShift(
                    newShiftTimes.entrata,
                    newShiftTimes.uscita,
                    newShiftTimes.pausa,
                    newShiftTimes.fine_pausa,
                    processingDate
                );
                if (pausaErr) {
                    toast({ title: 'Pausa non valida', description: pausaErr, variant: 'destructive' });
                    return;
                }
            }
        
            const makeupDayValue = newShiftIsMakeup && newShiftMakeupDay ? newShiftMakeupDay : undefined;

            for (const event of events) {
                if (event.time) {
                    const newDocRef = doc(timbratureCollectionRef);
                    const eventPayload: Omit<Timbratura, 'id'> = {
                        userId: operatorId, 
                        type: event.type, 
                        timestamp: createTimestamp(event.time),
                        status: 'sospesa' as const, 
                        viewedByOperator: false, 
                        isOvertime,
                        shiftId: manualShiftId,
                        ...(makeupDayValue && { makeupOfDay: makeupDayValue })
                    };
                    if (event.type === 'entrata') {
                        eventPayload.ignoreContractualStart = newShiftIgnoreContractual;
                    }
                    batch.set(newDocRef, eventPayload);
                }
            }
        }

        try {
            await batch.commit();
            toast({ title: 'Successo', description: `${datesToProcess.length} turni manuali aggiunti.` });

            sendNotificationToOperator(firestore, operator.id, {
                type: 'shift_modified',
                title: 'Nuovo Turno Inserito 📋',
                body: `L'amministratore ha registrato un nuovo turno per te.`,
                variables: {
                    data: format(datesToProcess[0] || new Date(), 'dd MMMM', { locale: it }),
                    operatore: `${operator.firstName} ${operator.lastName}`.trim(),
                },
                url: '/dashboard'
            });
        } catch (error) {
            toast({ title: 'Errore', description: 'Impossibile aggiungere i turni manuali.', variant: 'destructive'});
        }
        
        setIsAddShiftOpen(false);
        setNewShiftTimes({ entrata: '', uscita: '', pausa: '', fine_pausa: '' });
        setNewShiftIgnoreContractual(false);
        setNewShiftIsMakeup(false);
        setNewShiftMakeupDay('');
        setIsMultiSelect(false);
        setMultipleShiftDates([]);
    };
    
    
    const formatDate = (date: Timestamp | undefined | Date) => {
        if (!date) return 'N/D';
        const d = date instanceof Date ? date : (typeof (date as any).toDate === 'function' ? (date as any).toDate() : new Date((date as any).seconds * 1000));
        const formatted = format(d, 'EEEE d MMMM yyyy', { locale: it });
        return formatted
            .split(' ')
            .map((w, idx) => (idx === 0 || idx === 2) ? (w.charAt(0).toUpperCase() + w.slice(1)) : w)
            .join(' ');
    };
    
    const totalPages = Math.ceil(historicalShifts.length / ITEMS_PER_PAGE);
    const paginatedApprovedShifts = historicalShifts.slice(
        currentPage * ITEMS_PER_PAGE,
        (currentPage + 1) * ITEMS_PER_PAGE
    );
    
    const handleOvertimeShiftApprovalProcess = (shift: StraordinarioShift) => {
        if (!operator) return;
        const exitEvent = shift.events.find(e => e.type === 'uscita');
        if (!exitEvent) {
            toast({ title: 'Orario di uscita mancante', description: 'Non puoi approvare un turno privo di orario di uscita. Inserisci prima l\'uscita tramite "Modifica".', variant: 'destructive' });
            return;
        }
        const exitTimeStr = format(exitEvent.timestamp.toDate(), 'HH:mm');
        if (exitTimeStr === '23:59') {
            toast({ title: 'Impossibile approvare il turno', description: 'L\'orario di uscita è impostato a mezzanotte (23:59). Correggi prima l\'orario di uscita tramite "Modifica".', variant: 'destructive' });
            return;
        }
        handleOpenApproveDialog(shift, true);
    };

    const handleOvertimeShiftAction = async (shift: StraordinarioShift, action: 'approve' | 'reject', shouldNotify: boolean = false) => {
        if (!firestore || !operatorId || !operator) return;
    
        const shiftRef = doc(firestore, `app-users/${operatorId}/straordinari`, shift.id);
    
        const shiftDateFormatted = format(shift.date.toDate(), 'dd MMMM', { locale: it });

        if (action === 'reject') {
            await updateDoc(shiftRef, { status: 'rifiutato' });
            toast({ title: 'Successo', description: 'Turno straordinario rifiutato.' });

            sendNotificationToOperator(firestore, operator.id, {
                type: 'shift_rejected',
                title: 'Straordinario Rifiutato ❌',
                body: `Il tuo turno straordinario del ${shiftDateFormatted} è stato rifiutato.`,
                variables: {
                    data: shiftDateFormatted,
                    operatore: `${operator.firstName} ${operator.lastName}`.trim(),
                    tipo: 'straordinario',
                },
                url: '/dashboard'
            });
        } else { // approve
            const approvedOvertime = approvalContext ? parseHoursInput(approvalContext.overtimeHours) : 0;
            const savedManualStart = approvalContext?.useManualReferenceTimes && approvalContext.manualReferenceStart?.trim()
                ? approvalContext.manualReferenceStart.trim()
                : null;
            const savedManualEnd = approvalContext?.useManualReferenceTimes && approvalContext.manualReferenceEnd?.trim()
                ? approvalContext.manualReferenceEnd.trim()
                : null;
            const updateData: {
                status: 'approvato' | 'rifiutato';
                approvedHours?: number;
                wasApprovedOnce?: boolean;
                manualReferenceStart?: string | null;
                manualReferenceEnd?: string | null;
            } = {
                status: 'approvato',
                approvedHours: approvedOvertime,
                wasApprovedOnce: true,
                manualReferenceStart: savedManualStart,
                manualReferenceEnd: savedManualEnd,
            };

            await updateDoc(shiftRef, updateData);
            toast({ title: 'Successo', description: 'Turno straordinario approvato.' });

            if (shouldNotify) {
                const customTitleToSend = approvalContext?.customNotificationTitle;
                const customBodyToSend = approvalContext?.customNotificationBody;
                const straordinarieText = formatHoursLabel(approvedOvertime, 'straordinarie');

                sendNotificationToOperator(firestore, operator.id, {
                    type: 'shift_approved',
                    title: customTitleToSend || 'Straordinario Approvato ✅',
                    body: customBodyToSend || `Il tuo turno straordinario del ${shiftDateFormatted} (${straordinarieText || `${approvedOvertime}h`}) è stato approvato.`,
                    customTitle: customTitleToSend,
                    customBody: customBodyToSend,
                    variables: {
                        data: shiftDateFormatted,
                        operatore: `${operator.firstName} ${operator.lastName}`.trim(),
                        ore: String(approvedOvertime),
                        straordinarie: straordinarieText,
                        totale: straordinarieText,
                        tipo: 'straordinario',
                    },
                    url: '/dashboard'
                });
            }
        }
        
        setApprovalContext(null);
        setIsApproveDialogOpen(false);
        setIsDetailOvertimeOpen(false);
    };
    
    const calculateOvertimeShiftMinutes = (shift: StraordinarioShift, manualBreak?: ManualBreak) => {
        const eventsWithManual = getOvertimeEventsWithManualRef(shift);
        let { workedMinutes } = calculateShiftDetails(eventsWithManual, undefined, true);
        return workedMinutes;
    };
    
    const calculateOvertimeShiftHours = (shift: StraordinarioShift, manualBreak?: ManualBreak) => {
        return calculatePureOvertime(shift, operator, manualBreak);
    }
    
    const handleDeleteOvertimeShift = async () => {
        if (!firestore || !overtimeShiftToDelete || !operator) return;
        const docRef = doc(firestore, `app-users/${operator.id}/straordinari`, overtimeShiftToDelete.id);
        
        await deleteDoc(docRef).then(() => {
            toast({ title: 'Successo', description: 'Turno straordinario eliminato.' });
        }).catch((error: any) => {
            toast({ title: 'Errore', description: 'Impossibile eliminare il turno.', variant: 'destructive' });
        });
        
        setIsConfirmingOvertimeDelete(false);
        setOvertimeShiftToDelete(null);
        setIsDetailOvertimeOpen(false);
    };

    const handleOpenEditOvertimeDialog = (shift: StraordinarioShift) => {
        setEditingOvertimeShift(shift);
        const times = { entrata: '', uscita: '', pausa: '', fine_pausa: '' };
        shift.events.forEach(e => {
            times[e.type] = format(e.timestamp.toDate(), 'HH:mm');
        });
        setEditShiftTimes(times);
        const existingManualStart = shift.manualReferenceStart || '';
        const existingManualEnd = shift.manualReferenceEnd || '';
        const hasManualRef = Boolean(existingManualStart || existingManualEnd);
        setEditUseManualReference(hasManualRef);
        setEditManualReferenceStart(existingManualStart || times.entrata || '');
        setEditManualReferenceEnd(existingManualEnd || times.uscita || '');
        setIsEditOvertimeOpen(true);
    };

    const handleEditOvertimeShift = async () => {
        if (!firestore || !editingOvertimeShift || !editShiftTimes.entrata || !editShiftTimes.uscita || !operator) {
            toast({ title: 'Dati mancanti', description: 'Entrata e Uscita sono obbligatorie.', variant: 'destructive' });
            return;
        }

        const shiftDate = editingOvertimeShift.date.toDate();
        const createTimestamp = (time: string): Timestamp | null => {
            if (!time) return null;
            const [hours, minutes] = time.split(':').map(Number);
            if (isNaN(hours) || isNaN(minutes)) return null;
            return Timestamp.fromDate(set(shiftDate, { hours, minutes, seconds: 0, milliseconds: 0 }));
        };

        const newEvents: StraordinarioEvent[] = [];
        for (const type of ['entrata', 'pausa', 'fine_pausa', 'uscita'] as const) {
            const time = editShiftTimes[type];
            if (time) {
                const timestamp = createTimestamp(time);
                if (!timestamp) {
                    toast({ title: 'Orario non valido', description: `L'orario per '${type}' non è valido.`, variant: 'destructive' });
                    return;
                }
                newEvents.push({ type, timestamp, latitude: 0, longitude: 0 }); 
            }
        }
        
        newEvents.sort((a,b) => a.timestamp.toMillis() - b.timestamp.toMillis());
        
        const wasPreviouslyApproved = Boolean(
            (editingOvertimeShift as any).wasApprovedOnce ||
            (editingOvertimeShift as any).isReapproval ||
            editingOvertimeShift.status === 'approvato'
        );
        
        const docRef = doc(firestore, `app-users/${operator.id}/straordinari`, editingOvertimeShift.id);
        const savedManualStart = (editUseManualReference && editManualReferenceStart.trim()) ? editManualReferenceStart.trim() : null;
        const savedManualEnd = (editUseManualReference && editManualReferenceEnd.trim()) ? editManualReferenceEnd.trim() : null;
        const updatePayload: {
            events: StraordinarioEvent[];
            status: StraordinarioShift['status'];
            isAuto?: boolean;
            wasApprovedOnce?: boolean;
            manualReferenceStart?: string | null;
            manualReferenceEnd?: string | null;
        } = { 
            events: newEvents,
            status: 'in_attesa_di_approvazione', // Always require re-approval after edit
            isAuto: false,
            wasApprovedOnce: wasPreviouslyApproved,
            manualReferenceStart: savedManualStart,
            manualReferenceEnd: savedManualEnd,
        };
        
        await updateDoc(docRef, updatePayload).then(() => {
            toast({ title: 'Successo', description: 'Turno straordinario aggiornato. Richiede nuova approvazione.' });
            setIsEditOvertimeOpen(false);
            setEditingOvertimeShift(null);
            
            setDetailOvertimeShift(prev => prev ? ({ ...prev, events: newEvents, status: updatePayload.status, manualReferenceStart: savedManualStart, manualReferenceEnd: savedManualEnd, wasApprovedOnce: wasPreviouslyApproved, isReapproval: wasPreviouslyApproved } as any) : null);

        }).catch(err => {
            toast({ title: 'Errore', description: 'Impossibile aggiornare il turno.', variant: 'destructive' });
        });
    }
    
    const handleApproveOvertimeWithoutBreak = () => {
        if (overtimeShiftForBreak) {
            handleOpenApproveDialog(overtimeShiftForBreak, true);
        }
        setIsOvertimeMissingBreakConfirmOpen(false);
        setOvertimeShiftForBreak(null);
    };

    const handleAddOvertimeBreak = () => {
        if (!overtimeShiftForBreak) return;
        setBreakTimes({ start: '', end: '' });
        setIsOvertimeAddBreakDialogOpen(true);
        setIsOvertimeMissingBreakConfirmOpen(false);
    };
    
    const handleConfirmAddOvertimeBreak = () => {
        if (!overtimeShiftForBreak || !breakTimes.start || !breakTimes.end) return;
        handleOpenApproveDialog(overtimeShiftForBreak, true, breakTimes);
        setIsOvertimeAddBreakDialogOpen(false);
        setOvertimeShiftForBreak(null);
        setBreakTimes({ start: '', end: '' });
    };

    const handleSaveNote = async () => {
        if (!firestore || !operatorId || !editingNote) return;
    
        const dateString = format(editingNote.date, 'yyyy-MM-dd');
        const noteRef = doc(firestore, `app-users/${operatorId}/daily-notes`, dateString);
    
        const noteData = {
            note: noteContent,
            date: dateString,
            userId: operatorId,
            updatedAt: serverTimestamp()
        };
    
        setDoc(noteRef, noteData, { merge: true })
            .then(() => {
                toast({ title: 'Nota salvata'});
                setDailyNotes(prev => {
                    const existingNoteIndex = prev.findIndex(n => n.date === dateString);
                    if (existingNoteIndex > -1) {
                        const newNotes = [...prev];
                        newNotes[existingNoteIndex] = { ...newNotes[existingNoteIndex], note: noteContent };
                        return newNotes;
                    } else {
                        return [...prev, { date: dateString, note: noteContent }];
                    }
                });
            })
            .catch(err => {
                toast({ title: 'Errore', description: 'Impossibile salvare la nota.', variant: 'destructive' });
            })
            .finally(() => {
                setEditingNote(null);
                setNoteContent('');
            });
    };

    const handleFixOrphanedShift = async (eventsToFix: Timbratura[]) => {
        if (!firestore || !operatorId || eventsToFix.length === 0) return;
    
        const batch = writeBatch(firestore);
        const timbratureCollectionRef = collection(firestore, `app-users/${operatorId}/timbrature`);
        const newShiftId = doc(timbratureCollectionRef).id;
    
        eventsToFix.forEach(event => {
            const docRef = doc(timbratureCollectionRef, event.id);
            batch.update(docRef, { shiftId: newShiftId, status: 'sospesa' });
        });
    
        try {
            await batch.commit();
            toast({
                title: "Successo!",
                description: "Turno creato dagli eventi orfani. Ora puoi approvarlo dalla lista dei turni in attesa.",
                duration: 7000
            });
        } catch (error) {
            console.error("Error fixing orphaned shift:", error);
            toast({ title: 'Errore', description: 'Impossibile creare il turno.', variant: 'destructive' });
        }
    };

    const handleOpenOrphanEdit = (dayISO: string, events: Timbratura[], specificEvent?: Timbratura) => {
        const dayDate = new Date(dayISO);
        const times = { entrata: '', uscita: '', pausa: '', fine_pausa: '' };

        events.forEach(e => {
            if (e.timestamp && typeof (e.timestamp as any).toDate === 'function' && !times[e.type]) {
                times[e.type] = format(e.timestamp.toDate(), 'HH:mm');
            }
        });

        const clockInEvent = events.find(e => e.type === 'entrata');
        const defaultIgnoreContractual = clockInEvent?.ignoreContractualStart || false;
        const defaultMakeupDay = clockInEvent?.makeupOfDay || '';

        setOrphanEditState({
            dayDate,
            dayISO,
            events,
            entrata: times.entrata,
            uscita: times.uscita,
            pausa: times.pausa,
            fine_pausa: times.fine_pausa,
            ignoreContractualStart: defaultIgnoreContractual,
            makeupOfDay: defaultMakeupDay,
        });
        setIsEditOrphanOpen(true);
    };

    const handleSaveOrphanEdit = async () => {
        if (!firestore || !operator || !orphanEditState) return;

        const { dayDate, events, entrata, uscita, pausa, fine_pausa, ignoreContractualStart, makeupOfDay } = orphanEditState;

        if (!entrata && !uscita) {
            toast({ title: 'Dati mancanti', description: 'Inserisci almeno un orario di entrata o di uscita.', variant: 'destructive' });
            return;
        }

        if ((pausa && !fine_pausa) || (!pausa && fine_pausa)) {
            toast({ title: 'Pausa incompleta', description: 'Devi inserire sia l\'inizio che la fine della pausa.', variant: 'destructive' });
            return;
        }

        if (entrata && uscita && pausa && fine_pausa) {
            const pausaErr = validatePauseWithinShift(entrata, uscita, pausa, fine_pausa, dayDate);
            if (pausaErr) {
                toast({ title: 'Pausa non valida', description: pausaErr, variant: 'destructive' });
                return;
            }
        }

        setIsSavingOrphan(true);
        try {
            const batch = writeBatch(firestore);
            const timbratureCollectionRef = collection(firestore, `app-users/${operator.id}/timbrature`);
            const newShiftId = doc(timbratureCollectionRef).id;

            const createTimestamp = (timeStr: string): Timestamp => {
                const [h, m] = timeStr.split(':').map(Number);
                return Timestamp.fromDate(set(dayDate, { hours: h, minutes: m, seconds: 0, milliseconds: 0 }));
            };

            const desiredList: { type: 'entrata' | 'uscita' | 'pausa' | 'fine_pausa'; time: string }[] = [];
            if (entrata) desiredList.push({ type: 'entrata', time: entrata });
            if (pausa) desiredList.push({ type: 'pausa', time: pausa });
            if (fine_pausa) desiredList.push({ type: 'fine_pausa', time: fine_pausa });
            if (uscita) desiredList.push({ type: 'uscita', time: uscita });

            const existingByType = new Map<string, Timbratura>();
            events.forEach(e => {
                if (!existingByType.has(e.type)) {
                    existingByType.set(e.type, e);
                }
            });

            const usedExistingIds = new Set<string>();

            desiredList.forEach(item => {
                const existing = existingByType.get(item.type);
                const ts = createTimestamp(item.time);

                if (existing) {
                    usedExistingIds.add(existing.id);
                    const docRef = doc(timbratureCollectionRef, existing.id);
                    const updatePayload: any = {
                        timestamp: ts,
                        status: 'sospesa',
                        viewedByOperator: false,
                        shiftId: newShiftId,
                        makeupOfDay: makeupOfDay || null,
                        isAuto: false,
                        suggestedTime: null,
                    };
                    if (item.type === 'entrata') {
                        updatePayload.ignoreContractualStart = !!ignoreContractualStart;
                    }
                    batch.update(docRef, updatePayload);
                } else {
                    const newDocRef = doc(timbratureCollectionRef);
                    const newPayload: any = {
                        userId: operator.id,
                        type: item.type,
                        timestamp: ts,
                        status: 'sospesa',
                        viewedByOperator: false,
                        shiftId: newShiftId,
                        makeupOfDay: makeupOfDay || null,
                        isAuto: false,
                        isOvertime: false,
                    };
                    if (item.type === 'entrata') {
                        newPayload.ignoreContractualStart = !!ignoreContractualStart;
                    }
                    batch.set(newDocRef, newPayload);
                }
            });

            events.forEach(e => {
                if (!usedExistingIds.has(e.id)) {
                    const docRef = doc(timbratureCollectionRef, e.id);
                    batch.delete(docRef);
                }
            });

            await batch.commit();

            toast({
                title: 'Turno salvato con successo! 🎉',
                description: 'Le timbrature di entrata e uscita sono state collegate e il turno è pronto per l\'approvazione.',
            });

            setIsEditOrphanOpen(false);
            setOrphanEditState(null);
        } catch (error) {
            console.error('Error saving orphan shift:', error);
            toast({ title: 'Errore', description: 'Impossibile salvare il turno orfano.', variant: 'destructive' });
        } finally {
            setIsSavingOrphan(false);
        }
    };


    const handleDeleteOrphanedEvent = async () => {
        if (!firestore || !eventToDelete || !operatorId) return;
        const docRef = doc(firestore, `app-users/${operatorId}/timbrature`, eventToDelete.id);
        try {
            await deleteDoc(docRef);
            toast({ title: "Successo", description: "Evento orfano eliminato." });
        } catch (error) {
            toast({ title: 'Errore', description: 'Impossibile eliminare l\'evento.', variant: 'destructive' });
            console.error("Error deleting orphaned event: ", error);
        } finally {
            setEventToDelete(null);
        }
    };

    const handleSendManualReminder = async () => {
        if (!firestore || !operator) return;
        setIsSendingReminder(true);
        try {
            let title = '⏰ Promemoria Turno';
            let body = '';
            if (reminderType === 'entrata') {
                title = '⏰ Promemoria Inizio Turno';
                body = 'Ricordati di registrare la timbratura di entrata per il turno di oggi!';
            } else if (reminderType === 'uscita') {
                title = '⏰ Promemoria Fine Turno';
                body = 'Ricordati di registrare la timbratura di uscita per il turno di oggi!';
            } else {
                body = customReminderMsg.trim() || 'Ricordati di timbrare il tuo turno!';
            }

            await sendNotificationToOperator(firestore, operator.id, {
                type: 'shift_modified',
                title,
                body,
                variables: {
                    operatore: `${operator.firstName} ${operator.lastName}`.trim(),
                    data: format(new Date(), 'dd MMMM', { locale: it }),
                },
                url: '/dashboard'
            });

            toast({
                title: 'Promemoria Inviato! 🔔',
                description: `Notifica inviata con successo al dispositivo di ${operator.firstName} ${operator.lastName}.`,
            });
            setIsSendReminderOpen(false);
            setCustomReminderMsg('');
        } catch (err) {
            console.error('Errore invio promemoria manuale:', err);
            toast({ title: 'Errore', description: 'Impossibile inviare il promemoria.', variant: 'destructive' });
        } finally {
            setIsSendingReminder(false);
        }
    };

    const handleApproveRequest = async (request: Request, shouldNotify: boolean = false, isPaid: boolean = true) => {
        if (!firestore || !operator) return;
        try {
            const docRef = doc(firestore, `app-users/${operator.id}/requests`, request.id);
            const dailyCosts: Record<string, number> = {};
            
            const start = request.startDate?.toDate ? request.startDate.toDate() : new Date();
            const end = request.endDate?.toDate ? request.endDate.toDate() : start;
            const days = eachDayOfInterval({ start, end });
            
            if (isPaid) {
                if (request.type === 'permesso') {
                    const hours = request.hours || 0;
                    const rate = operator.hourlyRate || 0;
                    const cost = hours * rate;
                    const dateKey = format(days[0], 'yyyy-MM-dd');
                    dailyCosts[dateKey] = cost;
                } else if (request.type === 'ferie') {
                    days.forEach(day => {
                        const dayName = dayIndexToName[getDayFns(day)];
                        const schedHours = operator.workSchedule?.[dayName]?.totalHours || 8;
                        const cost = schedHours * (operator.hourlyRate || 0);
                        const dateKey = format(day, 'yyyy-MM-dd');
                        dailyCosts[dateKey] = cost;
                    });
                } else if (request.type === 'malattia') {
                    const cost = 8 * (operator.sickLeaveRate || operator.hourlyRate || 0);
                    days.forEach(day => {
                        const dateKey = format(day, 'yyyy-MM-dd');
                        dailyCosts[dateKey] = cost;
                    });
                } else if (request.type === 'assenza') {
                    days.forEach(day => {
                        const dateKey = format(day, 'yyyy-MM-dd');
                        dailyCosts[dateKey] = 0;
                    });
                } else if (request.type === 'festivita') {
                    days.forEach(day => {
                        const dateKey = format(day, 'yyyy-MM-dd');
                        const amt = request.amount !== undefined ? Number(request.amount) : ((request.hours || 1) * (operator.hourlyRate || 0));
                        dailyCosts[dateKey] = amt;
                    });
                }
            } else {
                days.forEach(day => {
                    const dateKey = format(day, 'yyyy-MM-dd');
                    dailyCosts[dateKey] = 0;
                });
            }
            
            const singleUpdateData: Record<string, any> = {
                status: 'approvato',
                viewedByOperator: (request.type === 'festivita' || request.type === 'malattia') ? true : false,
                dailyCosts,
                isPaid
            };
            if (request.type === 'festivita') {
                singleUpdateData.amount = isPaid ? (request.amount ?? ((request.hours || 1) * (operator.hourlyRate || 0))) : 0;
            } else if (request.amount !== undefined) {
                singleUpdateData.amount = request.amount;
            }
            const usage = !request.balanceDeducted ? computeRequestLeaveUsage(request, operator) : { ferieHours: 0, permessiHours: 0 };
            if (usage.ferieHours > 0 || usage.permessiHours > 0) {
                singleUpdateData.balanceDeducted = true;
                singleUpdateData.deductedFerieHours = usage.ferieHours;
                singleUpdateData.deductedPermessiHours = usage.permessiHours;
            }
            await updateDoc(docRef, singleUpdateData);
            if (usage.ferieHours > 0 || usage.permessiHours > 0) {
                await adjustOperatorLeaveBalance(firestore, operator.id, {
                    ferieHours: -usage.ferieHours,
                    permessiHours: -usage.permessiHours
                });
            }
            toast({ title: 'Successo', description: `Richiesta approvata (${isPaid ? 'retribuita' : 'non retribuita'}).` });

            const typeLabel = request.type.charAt(0).toUpperCase() + request.type.slice(1);
            const dateStr = format(start, 'dd MMMM', { locale: it });
            if (shouldNotify && request.type !== 'anticipo' && request.type !== 'festivita' && request.type !== 'malattia') {
                sendNotificationToOperator(firestore, operator.id, {
                    type: 'request_approved',
                    title: `Richiesta ${typeLabel} Approvata ✅`,
                    body: `La tua richiesta di ${request.type} del ${dateStr} (${isPaid ? 'retribuita' : 'non retribuita'}) è stata approvata dall'amministratore.`,
                    variables: {
                        data: dateStr,
                        operatore: `${operator.firstName} ${operator.lastName}`.trim(),
                        tipo: request.type,
                    },
                    url: '/dashboard'
                });
            }
        } catch (error) {
            console.error('Error approving request:', error);
            toast({ title: 'Errore', description: 'Impossibile approvare la richiesta.', variant: 'destructive' });
        }
    };

    const handleBatchApprove = async (shouldNotify: boolean = false) => {
        if (!firestore || !operator || selectedRequestIds.size === 0) return;
        setIsBatchApproving(true);
        try {
            const batch = writeBatch(firestore);
            const reqsToApprove = pendingRequests.filter(r => selectedRequestIds.has(r.id));

            let totalFerieToDeduct = 0;
            let totalPermessiToDeduct = 0;
            for (const req of reqsToApprove) {
                const docRef = doc(firestore, `app-users/${operator.id}/requests`, req.id);
                const dailyCosts: Record<string, number> = {};
                const start = req.startDate?.toDate ? req.startDate.toDate() : new Date();
                const end = req.endDate?.toDate ? req.endDate.toDate() : start;
                const days = eachDayOfInterval({ start, end });

                if (isPaidForApproval) {
                    if (req.type === 'permesso') {
                        const hours = req.hours || 0;
                        const rate = operator.hourlyRate || 0;
                        const cost = hours * rate;
                        const dateKey = format(days[0], 'yyyy-MM-dd');
                        dailyCosts[dateKey] = cost;
                    } else if (req.type === 'ferie') {
                        days.forEach(day => {
                            const dayName = dayIndexToName[getDayFns(day)];
                            const schedHours = operator.workSchedule?.[dayName]?.totalHours || 8;
                            const cost = schedHours * (operator.hourlyRate || 0);
                            const dateKey = format(day, 'yyyy-MM-dd');
                            dailyCosts[dateKey] = cost;
                        });
                    } else if (req.type === 'malattia') {
                        const cost = 8 * (operator.sickLeaveRate || operator.hourlyRate || 0);
                        days.forEach(day => {
                            const dateKey = format(day, 'yyyy-MM-dd');
                            dailyCosts[dateKey] = cost;
                        });
                    } else if (req.type === 'assenza') {
                        days.forEach(day => {
                            const dateKey = format(day, 'yyyy-MM-dd');
                            dailyCosts[dateKey] = 0;
                        });
                    } else if (req.type === 'festivita') {
                        days.forEach(day => {
                            const dateKey = format(day, 'yyyy-MM-dd');
                            const amt = req.amount !== undefined ? Number(req.amount) : ((req.hours || 1) * (operator.hourlyRate || 0));
                            dailyCosts[dateKey] = amt;
                        });
                    }
                } else {
                    days.forEach(day => {
                        const dateKey = format(day, 'yyyy-MM-dd');
                        dailyCosts[dateKey] = 0;
                    });
                }

                const batchUpdateData: Record<string, any> = {
                    status: 'approvato',
                    viewedByOperator: (req.type === 'festivita' || req.type === 'malattia') ? true : false,
                    dailyCosts,
                    isPaid: isPaidForApproval
                };
                if (req.type === 'festivita') {
                    batchUpdateData.amount = isPaidForApproval ? (req.amount ?? ((req.hours || 1) * (operator.hourlyRate || 0))) : 0;
                } else if (req.amount !== undefined) {
                    batchUpdateData.amount = req.amount;
                }
                const usage = !req.balanceDeducted ? computeRequestLeaveUsage(req, operator) : { ferieHours: 0, permessiHours: 0 };
                if (usage.ferieHours > 0 || usage.permessiHours > 0) {
                    batchUpdateData.balanceDeducted = true;
                    batchUpdateData.deductedFerieHours = usage.ferieHours;
                    batchUpdateData.deductedPermessiHours = usage.permessiHours;
                    totalFerieToDeduct += usage.ferieHours;
                    totalPermessiToDeduct += usage.permessiHours;
                }
                batch.update(docRef, batchUpdateData);
            }

            await batch.commit();
            if (totalFerieToDeduct > 0 || totalPermessiToDeduct > 0) {
                await adjustOperatorLeaveBalance(firestore, operator.id, {
                    ferieHours: -totalFerieToDeduct,
                    permessiHours: -totalPermessiToDeduct
                });
            }

            const notifiableReqs = reqsToApprove.filter(r => r.type !== 'malattia' && r.type !== 'anticipo' && r.type !== 'festivita');
            if (shouldNotify && notifiableReqs.length > 0) {
                sendNotificationToOperator(firestore, operator.id, {
                    type: 'request_approved',
                    title: `Richieste Approvate (${notifiableReqs.length}) ✅`,
                    body: `${notifiableReqs.length} richieste (${isPaidForApproval ? 'retribuite' : 'non retribuite'}) sono state approvate dall'amministratore.`,
                    variables: {
                        data: format(new Date(), 'dd MMMM', { locale: it }),
                        operatore: `${operator.firstName} ${operator.lastName}`.trim(),
                        tipo: 'richieste multiple',
                    },
                    url: '/dashboard'
                });
            }

            toast({
                title: 'Successo',
                description: `${reqsToApprove.length} richieste approvate con successo (${isPaidForApproval ? 'retribuite' : 'non retribuite'}).`
            });
            setSelectedRequestIds(new Set());
            setIsBatchApprovalOpen(false);
        } catch (error) {
            console.error('Error batch approving requests:', error);
            toast({ title: 'Errore', description: 'Impossibile approvare le richieste selezionate.', variant: 'destructive' });
        } finally {
            setIsBatchApproving(false);
        }
    };

    const handleRejectRequest = async (requestId: string) => {
        if (!firestore || !operator) return;
        try {
            const docRef = doc(firestore, `app-users/${operator.id}/requests`, requestId);
            await updateDoc(docRef, {
                status: 'rifiutato',
                viewedByOperator: false
            });
            toast({ title: 'Richiesta rifiutata' });

            sendNotificationToOperator(firestore, operator.id, {
                type: 'request_rejected',
                title: 'Richiesta Rifiutata ❌',
                body: `Una tua richiesta è stata rifiutata dall'amministratore.`,
                variables: {
                    data: format(new Date(), 'dd MMMM', { locale: it }),
                    operatore: `${operator.firstName} ${operator.lastName}`.trim(),
                },
                url: '/dashboard'
            });
        } catch (error) {
            toast({ title: 'Errore', description: 'Impossibile rifiutare la richiesta.', variant: 'destructive' });
        }
    };

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
                    <div>
                        <div className='flex items-center gap-2'>
                           <h1 className="text-3xl font-bold tracking-tight">{operator.firstName} {operator.lastName}</h1>
                           <Button variant="ghost" size="icon" onClick={() => setIsHelpOpen(true)}><Info className="h-5 w-5"/></Button>
                         </div>
                        <p className="text-muted-foreground">Gestione Turni (Codice: {operator.username})</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button variant="secondary" onClick={() => setIsAddRequestOpen(true)} className="border border-input text-xs sm:text-sm">
                            <CalendarIcon className="mr-1.5 h-4 w-4 text-primary" />
                            <span className="hidden sm:inline">Aggiungi Richiesta (Ferie/Malattie/Permessi/Assenze)</span>
                            <span className="sm:hidden">Aggiungi Richiesta</span>
                        </Button>
                        <Button onClick={() => setIsAddShiftOpen(true)} className="text-xs sm:text-sm">
                            <PlusCircle className="mr-1.5 h-4 w-4" />
                            <span className="hidden sm:inline">Aggiungi Turno Manuale</span>
                            <span className="sm:hidden">Nuovo Turno</span>
                        </Button>
                    </div>
                </CardHeader>
            </Card>

            <Tabs defaultValue={initialTab} className="w-full">
                <TabsList className="grid w-full grid-cols-2 mb-8">
                    <TabsTrigger value="shifts">Gestione Turni</TabsTrigger>
                    <TabsTrigger value="report">Dashboard Fine Mese</TabsTrigger>
                </TabsList>

                <TabsContent value="shifts" className="space-y-6">
                    {Object.keys(orphanedEventsByDay).length > 0 && (
                        <Card className="mb-6 border-amber-500 bg-amber-500/10">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-amber-700">
                                    <AlertCircle className="h-5 w-5" />
                                    Risolvi Timbrature Orfane
                                </CardTitle>
                                <CardDescription className="text-amber-600">
                                    Sono stati trovati eventi di timbratura non raggruppati. Puoi unirli per creare un turno valido o eliminarli singolarmente.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                {Object.entries(orphanedEventsByDay).map(([dayISO, events]) => (
                                    <div key={dayISO} className="p-3.5 sm:p-4 border rounded-xl bg-background shadow-sm space-y-3">
                                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 pb-2 border-b">
                                            <div>
                                                <h4 className="font-bold text-base sm:text-lg">{formatDate(new Date(dayISO))}</h4>
                                                <p className="text-xs text-muted-foreground">
                                                    Clicca su una timbratura o sul tasto "Modifica / Completa" per impostare entrate e uscite.
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2 self-end sm:self-auto">
                                                <Button size="sm" onClick={() => handleOpenOrphanEdit(dayISO, events)} className="gap-1.5 font-semibold bg-primary text-primary-foreground">
                                                    <Pencil className="h-4 w-4" />
                                                    Modifica / Completa Turno
                                                </Button>
                                                <Button size="sm" variant="outline" onClick={() => handleFixOrphanedShift(events)} title="Collega automaticamente gli eventi esistenti">
                                                    <Wand2 className="h-3.5 w-3.5 mr-1" />
                                                    Unisci
                                                </Button>
                                            </div>
                                        </div>
                                        <Table>
                                            <TableBody>
                                                {events.map(event => (
                                                    <TableRow 
                                                        key={event.id}
                                                        className="cursor-pointer hover:bg-amber-500/10 transition-colors group"
                                                        onClick={() => handleOpenOrphanEdit(dayISO, events, event)}
                                                        title="Clicca per entrare e modificare entrate e uscite"
                                                    >
                                                        <TableCell className="font-semibold text-sm sm:text-base">
                                                            <div className="flex items-center gap-2">
                                                                <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                                                                <span>{event.timestamp && typeof (event.timestamp as any).toDate === 'function' ? format(event.timestamp.toDate(), 'HH:mm', { locale: it }) : 'N/D'}</span>
                                                            </div>
                                                        </TableCell>
                                                        <TableCell className="capitalize">
                                                            <Badge variant="outline" className={cn(
                                                                "text-xs font-semibold px-2.5 py-0.5",
                                                                event.type === 'entrata' ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300" :
                                                                event.type === 'uscita' ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300" :
                                                                "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300"
                                                            )}>
                                                                {event.type}
                                                            </Badge>
                                                        </TableCell>
                                                        <TableCell className="text-right space-x-1">
                                                            <Button 
                                                                variant="outline" 
                                                                size="sm" 
                                                                className="h-8 px-2.5 text-xs gap-1 border-amber-300 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/50"
                                                                onClick={(e) => { e.stopPropagation(); handleOpenOrphanEdit(dayISO, events, event); }}
                                                            >
                                                                <Pencil className="h-3.5 w-3.5" />
                                                                Modifica
                                                            </Button>
                                                            <Button 
                                                                variant="ghost" 
                                                                size="icon" 
                                                                className="h-8 w-8 text-destructive hover:bg-destructive/10"
                                                                onClick={(e) => { e.stopPropagation(); setEventToDelete(event); }}
                                                                title="Elimina questa timbratura orfana"
                                                            >
                                                                <Trash2 className="h-4 w-4" />
                                                            </Button>
                                                        </TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                        </Table>
                                    </div>
                                ))}
                            </CardContent>
                        </Card>
                    )}
                    {/* TIMBRATURE E RICHIESTE IN SOSPESO */}
                    <div className="space-y-4">
                        <div className="flex items-center justify-between">
                            <div>
                                <h2 className="text-xl font-bold tracking-tight">Timbrature e Richieste in Sospeso</h2>
                                <p className="text-xs text-muted-foreground">Turni, straordinari e richieste di ferie/permessi/assenze in attesa di approvazione</p>
                            </div>
                            {(pendingShifts.length + pendingOvertimeShifts.length + pendingRequests.length) > 0 && (
                                <Badge variant="destructive" className="font-semibold">
                                    {pendingShifts.length + pendingOvertimeShifts.length + pendingRequests.length} in sospeso
                                </Badge>
                            )}
                        </div>

                        {/* 1. Richieste in Sospeso */}
                        {pendingRequests.length > 0 && (
                            <Card className="border-blue-500/30 bg-blue-500/5">
                                <CardHeader className="pb-3">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                        <div>
                                            <CardTitle className="text-base font-semibold flex items-center gap-2 text-blue-700 dark:text-blue-400">
                                                <CalendarIcon className="h-4 w-4" />
                                                Richieste in Attesa ({pendingRequests.length})
                                            </CardTitle>
                                            <CardDescription>Ferie, permessi, malattie e assenze inviate dall'operatore o in attesa di approvazione.</CardDescription>
                                        </div>

                                        {/* Bottoni Selezione Multipla */}
                                        {selectedRequestIds.size > 0 && (
                                            <div className="flex flex-wrap items-center gap-2 animate-in fade-in">
                                                <Button 
                                                    onClick={() => {
                                                        setIsPaidForApproval(false);
                                                        setIsBatchApprovalOpen(true);
                                                    }}
                                                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-9 shadow-sm"
                                                    size="sm"
                                                >
                                                    <CheckCircle className="h-4 w-4 mr-1.5" />
                                                    Approva Selezionate ({selectedRequestIds.size})
                                                </Button>
                                                <Button 
                                                    variant="destructive"
                                                    onClick={handleBatchDeleteRequests}
                                                    className="font-bold h-9 shadow-sm"
                                                    size="sm"
                                                >
                                                    <Trash2 className="h-4 w-4 mr-1.5" />
                                                    Elimina Selezionate ({selectedRequestIds.size})
                                                </Button>
                                                <Button 
                                                    variant="ghost" 
                                                    size="sm" 
                                                    onClick={() => setSelectedRequestIds(new Set())}
                                                    className="h-9 text-xs text-muted-foreground"
                                                >
                                                    Deseleziona
                                                </Button>
                                            </div>
                                        )}
                                    </div>

                                    {/* FILTRI RAPIDI PER TIPO (MALATTIE, FERIE, PERMESSI, ECC.) */}
                                    <div className="flex flex-wrap items-center gap-1.5 pt-2">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={requestTypeFilter === 'all' ? 'default' : 'outline'}
                                            onClick={() => setRequestTypeFilter('all')}
                                            className="h-7 text-xs px-2.5 rounded-full"
                                        >
                                            Tutte ({requestCounts.all})
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={requestTypeFilter === 'malattia' ? 'default' : 'outline'}
                                            onClick={() => setRequestTypeFilter('malattia')}
                                            className={cn(
                                                "h-7 text-xs px-2.5 rounded-full",
                                                requestTypeFilter === 'malattia' 
                                                    ? "bg-amber-600 text-white hover:bg-amber-700" 
                                                    : "border-amber-300 text-amber-800 dark:text-amber-300 hover:bg-amber-50"
                                            )}
                                        >
                                            🤒 Malattie ({requestCounts.malattia})
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={requestTypeFilter === 'ferie' ? 'default' : 'outline'}
                                            onClick={() => setRequestTypeFilter('ferie')}
                                            className={cn(
                                                "h-7 text-xs px-2.5 rounded-full",
                                                requestTypeFilter === 'ferie' 
                                                    ? "bg-blue-600 text-white hover:bg-blue-700" 
                                                    : "border-blue-300 text-blue-800 dark:text-blue-300 hover:bg-blue-50"
                                            )}
                                        >
                                            🏖️ Ferie ({requestCounts.ferie})
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={requestTypeFilter === 'permesso' ? 'default' : 'outline'}
                                            onClick={() => setRequestTypeFilter('permesso')}
                                            className={cn(
                                                "h-7 text-xs px-2.5 rounded-full",
                                                requestTypeFilter === 'permesso' 
                                                    ? "bg-purple-600 text-white hover:bg-purple-700" 
                                                    : "border-purple-300 text-purple-800 dark:text-purple-300 hover:bg-purple-50"
                                            )}
                                        >
                                            ⏱️ Permessi ({requestCounts.permesso})
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={requestTypeFilter === 'assenza' ? 'default' : 'outline'}
                                            onClick={() => setRequestTypeFilter('assenza')}
                                            className={cn(
                                                "h-7 text-xs px-2.5 rounded-full",
                                                requestTypeFilter === 'assenza' 
                                                    ? "bg-red-600 text-white hover:bg-red-700" 
                                                    : "border-red-300 text-red-800 dark:text-red-300 hover:bg-red-50"
                                            )}
                                        >
                                            ❌ Assenze ({requestCounts.assenza})
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={requestTypeFilter === 'festivita' ? 'default' : 'outline'}
                                            onClick={() => setRequestTypeFilter('festivita')}
                                            className={cn(
                                                "h-7 text-xs px-2.5 rounded-full",
                                                requestTypeFilter === 'festivita' 
                                                    ? "bg-indigo-600 text-white hover:bg-indigo-700" 
                                                    : "border-indigo-300 text-indigo-800 dark:text-indigo-300 hover:bg-indigo-50"
                                            )}
                                        >
                                            🎉 Festività ({requestCounts.festivita})
                                        </Button>
                                    </div>
                                </CardHeader>
                                <CardContent>
                                    <div className="border rounded-lg overflow-x-auto bg-background">
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead className="w-10">
                                                        <Checkbox 
                                                            checked={
                                                                filteredPendingRequests.length > 0 && 
                                                                filteredPendingRequests.every(r => selectedRequestIds.has(r.id))
                                                            }
                                                            onCheckedChange={(checked) => {
                                                                const newSet = new Set(selectedRequestIds);
                                                                if (checked) {
                                                                    filteredPendingRequests.forEach(r => newSet.add(r.id));
                                                                } else {
                                                                    filteredPendingRequests.forEach(r => newSet.delete(r.id));
                                                                }
                                                                setSelectedRequestIds(newSet);
                                                            }}
                                                            aria-label="Seleziona tutte"
                                                        />
                                                    </TableHead>
                                                    <TableHead>Tipo</TableHead>
                                                    <TableHead>Dal</TableHead>
                                                    <TableHead>Al</TableHead>
                                                    <TableHead>Dettaglio / Importo</TableHead>
                                                    <TableHead>Motivazione</TableHead>
                                                    <TableHead className="text-right">Azioni</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {filteredPendingRequests.length === 0 ? (
                                                    <TableRow>
                                                        <TableCell colSpan={7} className="text-center py-6 text-sm text-muted-foreground">
                                                            Nessuna richiesta trovata per questo filtro.
                                                        </TableCell>
                                                    </TableRow>
                                                ) : (
                                                    filteredPendingRequests.map((req) => {
                                                        const startDate = req.startDate?.toDate ? req.startDate.toDate() : new Date();
                                                        const endDate = req.endDate?.toDate ? req.endDate.toDate() : startDate;
                                                        const isSelected = selectedRequestIds.has(req.id);
                                                        return (
                                                            <TableRow key={req.id} className={cn(isSelected && "bg-emerald-50/50 dark:bg-emerald-950/20", req.type === 'festivita' && "bg-indigo-50/30 dark:bg-indigo-950/20")}>
                                                                <TableCell>
                                                                    <Checkbox 
                                                                        checked={isSelected}
                                                                        onCheckedChange={(checked) => {
                                                                            const newSet = new Set(selectedRequestIds);
                                                                            if (checked) {
                                                                                newSet.add(req.id);
                                                                            } else {
                                                                                newSet.delete(req.id);
                                                                            }
                                                                            setSelectedRequestIds(newSet);
                                                                        }}
                                                                        aria-label={`Seleziona richiesta ${req.id}`}
                                                                    />
                                                                </TableCell>
                                                                <TableCell>
                                                                    <Badge variant="outline" className={cn(
                                                                        req.type === 'ferie' && 'bg-blue-100 text-blue-700 border-blue-200 font-semibold',
                                                                        req.type === 'malattia' && 'bg-amber-100 text-amber-700 border-amber-200 font-semibold',
                                                                        req.type === 'permesso' && 'bg-purple-100 text-purple-700 border-purple-200 font-semibold',
                                                                        req.type === 'assenza' && 'bg-red-100 text-red-700 border-red-200 font-semibold',
                                                                        req.type === 'straordinario' && 'bg-orange-100 text-orange-700 border-orange-200 font-semibold',
                                                                        req.type === 'festivita' && 'bg-indigo-100 text-indigo-800 border-indigo-300 font-bold'
                                                                    )}>
                                                                        {req.type === 'festivita' ? '🎉 Festività' : (req.type.charAt(0).toUpperCase() + req.type.slice(1))}
                                                                    </Badge>
                                                                </TableCell>
                                                                <TableCell className="font-medium whitespace-nowrap">{format(startDate, 'dd/MM/yyyy')}</TableCell>
                                                                <TableCell className="font-medium whitespace-nowrap">{format(endDate, 'dd/MM/yyyy')}</TableCell>
                                                                <TableCell className="whitespace-nowrap">
                                                                    {req.type === 'festivita' ? (
                                                                        <span className="font-bold text-indigo-700 dark:text-indigo-300">
                                                                            € {(req.amount ?? ((req.hours || 1) * (operator.hourlyRate || 0))).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ({req.hours || 1}h)
                                                                        </span>
                                                                    ) : (
                                                                        req.hours ? `${req.hours}h` : 'Intera giornata'
                                                                    )}
                                                                </TableCell>
                                                                <TableCell className="max-w-[200px] truncate text-xs text-muted-foreground">
                                                                    {req.reason || '-'}
                                                                </TableCell>
                                                                <TableCell className="text-right whitespace-nowrap">
                                                                    <div className="flex items-center justify-end gap-1">
                                                                        {req.type === 'festivita' ? (
                                                                            <>
                                                                                <Button 
                                                                                    variant="outline" 
                                                                                    size="sm" 
                                                                                    onClick={() => handleOpenFestivitaDialog(req)} 
                                                                                    className="h-8 text-indigo-700 hover:text-indigo-800 hover:bg-indigo-50 border-indigo-300 font-bold"
                                                                                >
                                                                                    <CheckCircle className="h-4 w-4 mr-1 text-emerald-600" /> Gestisci / Approva
                                                                                </Button>
                                                                                <Button 
                                                                                    variant="outline" 
                                                                                    size="sm" 
                                                                                    onClick={() => handleQuickRejectFestivita(req)} 
                                                                                    className="h-8 text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-200"
                                                                                >
                                                                                    <XCircle className="h-4 w-4 mr-1" /> Non Pagare (0€)
                                                                                </Button>
                                                                                <Button 
                                                                                    variant="ghost" 
                                                                                    size="icon" 
                                                                                    onClick={() => handleDeleteRequest(req.id)} 
                                                                                    title="Elimina voce festività"
                                                                                    className="h-8 w-8 text-destructive hover:bg-destructive/10"
                                                                                >
                                                                                    <Trash2 className="h-4 w-4" />
                                                                                </Button>
                                                                            </>
                                                                        ) : (
                                                                            <>
                                                                                <Button 
                                                                                    variant="outline" 
                                                                                    size="sm" 
                                                                                    onClick={() => handleOpenRequestEditDialog(req)} 
                                                                                    title="Modifica tipologia, ore o date della richiesta"
                                                                                    className="h-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50 border-blue-200"
                                                                                >
                                                                                    <Pencil className="h-3.5 w-3.5 mr-1" /> Modifica
                                                                                </Button>
                                                                                <Button 
                                                                                    variant="outline" 
                                                                                    size="sm" 
                                                                                    onClick={() => {
                                                                                        setIsPaidForApproval(false);
                                                                                        setRequestToApprove(req);
                                                                                    }} 
                                                                                    className="h-8 text-green-600 hover:text-green-700 hover:bg-green-50 border-green-200"
                                                                                >
                                                                                    <CheckCircle className="h-4 w-4 mr-1" /> Approva
                                                                                </Button>
                                                                                <Button 
                                                                                    variant="outline" 
                                                                                    size="sm" 
                                                                                    onClick={() => handleRejectRequest(req.id)} 
                                                                                    className="h-8 text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-200"
                                                                                >
                                                                                    <XCircle className="h-4 w-4 mr-1" /> Rifiuta
                                                                                </Button>
                                                                                <Button 
                                                                                    variant="ghost" 
                                                                                    size="icon" 
                                                                                    onClick={() => handleDeleteRequest(req.id)} 
                                                                                    className="h-8 w-8 text-destructive hover:bg-destructive/10"
                                                                                >
                                                                                    <Trash2 className="h-4 w-4" />
                                                                                </Button>
                                                                            </>
                                                                        )}
                                                                    </div>
                                                                </TableCell>
                                                            </TableRow>
                                                        );
                                                    })
                                                )}
                                            </TableBody>
                                        </Table>
                                    </div>
                                </CardContent>
                            </Card>
                        )}

                        {/* 2. Turni e Timbrature Ordinarie e Assenze in Attesa */}
                        {(pendingShifts.length > 0 || pendingAbsences.length > 0) && (
                            <Card>
                                <CardHeader>
                                    <CardTitle className="text-base font-semibold">Turni e Assenze in Attesa ({pendingShifts.length + pendingAbsences.length})</CardTitle>
                                    <CardDescription>Revisiona e approva i turni registrati e le assenze rilevate.</CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <div className="border rounded-lg overflow-x-auto">
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>Data Turno</TableHead>
                                                    <TableHead>Inizio</TableHead>
                                                    <TableHead>Fine</TableHead>
                                                    <TableHead>Durata</TableHead>
                                                    <TableHead>Stato</TableHead>
                                                    <TableHead className="text-right">Azioni</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {pendingShifts.map((shift, index) => {
                                                    const startTime = shift.events[0]?.timestamp;
                                                    const exitEvent = shift.events.find(e => e.type === 'uscita');
                                                    const endTime = exitEvent?.timestamp;
                                                    const suggestedTime = exitEvent?.suggestedTime;
                                                    const isAutoVoided = shift.events.some(e => e.type === 'uscita' && e.isAuto);
                                                    const isAutoEntry = shift.events.some(e => e.type === 'entrata' && e.isAuto);
                                                    const entryEvent = shift.events.find(e => e.type === 'entrata');
                                                    const entrySuggested = entryEvent?.suggestedTime;
                                                    
                                                    return (
                                                        <TableRow key={index} className={cn((isAutoVoided || isAutoEntry) && "bg-red-50 dark:bg-red-950/20")}>
                                                            <TableCell className='flex items-center gap-2 whitespace-nowrap'>
                                                              {shift.isOnLeaveDay && <AlertCircle className="h-5 w-5 text-yellow-500" />}
                                                              {(isAutoVoided || isAutoEntry) && <AlertTriangle className="h-5 w-5 text-red-600" />}
                                                              {formatDate(startTime)}
                                                              {shift.makeupOfDay && <Badge variant="outline">Recupero</Badge>}
                                                              {(isAutoVoided || isAutoEntry) && <Badge variant="destructive" className="ml-2 bg-red-600 animate-pulse">Dimenticata!</Badge>}
                                                            </TableCell>
                                                            <TableCell className="whitespace-nowrap">
                                                                {entryEvent?.status === 'sospesa' && entryEvent.suggestedTime && !entryEvent.originalTime ? '--:--' : (startTime ? format(startTime.toDate(), 'HH:mm') : '--:--')}
                                                                {(entrySuggested && entryEvent?.status === 'sospesa') ? (
                                                                    entryEvent?.originalTime ? (
                                                                        <span className="block text-[10px] text-orange-600 font-bold bg-orange-500/10 px-1 py-0.5 rounded mt-1 w-fit">Rettifica: {entrySuggested}</span>
                                                                    ) : (
                                                                        <span className="block text-[10px] text-blue-600 font-bold bg-blue-500/10 px-1 py-0.5 rounded mt-1 w-fit">Dichiarato: {entrySuggested}</span>
                                                                    )
                                                                ) : (entryEvent?.isRectified || entryEvent?.rectificationStatus === 'approvata' || entryEvent?.originalTime) ? (
                                                                    <span className="block text-[10px] text-purple-600 font-bold bg-purple-500/10 px-1 py-0.5 rounded mt-1 w-fit">
                                                                        Rettificata{entryEvent?.originalTime ? ` (era ${entryEvent.originalTime})` : ''}
                                                                    </span>
                                                                ) : null}
                                                            </TableCell>
                                                            <TableCell className="whitespace-nowrap">
                                                                {exitEvent?.status === 'sospesa' && exitEvent.suggestedTime && !exitEvent.originalTime ? '--:--' : (endTime ? format(endTime.toDate(), 'HH:mm') : '--:--')}
                                                                {(suggestedTime && exitEvent?.status === 'sospesa') ? (
                                                                    exitEvent?.originalTime ? (
                                                                        <span className="block text-[10px] text-orange-600 font-bold bg-orange-500/10 px-1 py-0.5 rounded mt-1 w-fit">Rettifica: {suggestedTime}</span>
                                                                    ) : (
                                                                        <span className="block text-[10px] text-blue-600 font-bold bg-blue-500/10 px-1 py-0.5 rounded mt-1 w-fit">Dichiarato: {suggestedTime}</span>
                                                                    )
                                                                ) : (exitEvent?.isRectified || exitEvent?.rectificationStatus === 'approvata' || exitEvent?.originalTime) ? (
                                                                    <span className="block text-[10px] text-purple-600 font-bold bg-purple-500/10 px-1 py-0.5 rounded mt-1 w-fit">
                                                                        Rettificata{exitEvent?.originalTime ? ` (era ${exitEvent.originalTime})` : ''}
                                                                    </span>
                                                                ) : null}
                                                            </TableCell>
                                                            <TableCell className="whitespace-nowrap">{formatMinutes(shift.workDuration)}</TableCell>
                                                            <TableCell className="whitespace-nowrap">
                                                                <Badge variant={
                                                                    shift.status === 'in_sospeso' ? 'default'
                                                                    : shift.status === 'confermato' ? 'secondary'
                                                                    : 'outline'
                                                                } className={cn(
                                                                    shift.status === 'in_sospeso' && 'bg-yellow-500 text-white',
                                                                    shift.status === 'in_corso' && 'bg-blue-500 text-white'
                                                                    )}>
                                                                {shift.status.replace('_', ' ')}
                                                                </Badge>
                                                            </TableCell>
                                                            <TableCell className="text-right whitespace-nowrap">
                                                                <Button variant="ghost" size="icon" onClick={() => handleOpenDetailDialog({ ...shift, itemType: 'regular' })}>
                                                                    <Eye className="h-5 w-5" />
                                                                </Button>
                                                                 <Button variant="ghost" size="icon" onClick={() => { setShiftToDelete(shift); setIsConfirmingDelete(true); }}>
                                                                    <Trash2 className="h-5 w-5 text-destructive" />
                                                                </Button>
                                                            </TableCell>
                                                        </TableRow>
                                                    )
                                                })}
                                                {pendingAbsences.map((absence) => (
                                                    <TableRow key={absence.id} className="bg-red-50/50 dark:bg-red-950/20 border-l-4 border-l-red-500">
                                                        <TableCell className='flex items-center gap-2 whitespace-nowrap font-medium text-red-950 dark:text-red-200'>
                                                            <AlertCircle className="h-5 w-5 text-red-600 shrink-0" />
                                                            <span>{format(absence.date, 'EEEE d MMMM yyyy', { locale: it })}</span>
                                                            <Badge variant="destructive" className="ml-1 bg-red-600 font-bold">Assenza</Badge>
                                                        </TableCell>
                                                        <TableCell className="whitespace-nowrap text-muted-foreground text-xs font-mono">--:--</TableCell>
                                                        <TableCell className="whitespace-nowrap text-muted-foreground text-xs font-mono">--:--</TableCell>
                                                        <TableCell className="whitespace-nowrap text-xs font-semibold text-red-600">
                                                            0h (Mancata timbratura)
                                                        </TableCell>
                                                        <TableCell className="whitespace-nowrap">
                                                            <Badge className="bg-yellow-500 text-white font-bold text-xs">
                                                                In attesa
                                                            </Badge>
                                                        </TableCell>
                                                        <TableCell className="text-right whitespace-nowrap">
                                                            <div className="flex items-center justify-end gap-1.5">
                                                                <Button 
                                                                    variant="ghost" 
                                                                    size="icon" 
                                                                    onClick={() => handleOpenPendingAbsenceDialog({ date: absence.date, contractualHours: 0 })}
                                                                    title="Dettaglio e modifica assenza"
                                                                >
                                                                    <Eye className="h-5 w-5" />
                                                                </Button>
                                                                <Button 
                                                                    variant="outline" 
                                                                    size="sm" 
                                                                    onClick={() => handleApproveAbsence(absence.date)}
                                                                    className="h-8 text-green-700 hover:text-green-800 hover:bg-green-100 border-green-300 font-bold gap-1"
                                                                >
                                                                    <CheckCircle className="h-4 w-4" /> Approva
                                                                </Button>
                                                                <Button 
                                                                    variant="outline" 
                                                                    size="sm" 
                                                                    onClick={() => handleRejectAbsence(absence.date)}
                                                                    className="h-8 text-rose-700 hover:text-rose-800 hover:bg-rose-100 border-rose-300 font-bold gap-1"
                                                                >
                                                                    <XCircle className="h-4 w-4" /> Non approvi
                                                                </Button>
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                        </Table>
                                    </div>
                                </CardContent>
                            </Card>
                        )}

                        {/* 3. Turni Straordinari in Attesa */}
                        {pendingOvertimeShifts.length > 0 && (
                            <Card>
                                <CardHeader>
                                    <CardTitle className="text-base font-semibold">Turni Straordinari da Gestire ({pendingOvertimeShifts.length})</CardTitle>
                                    <CardDescription>Gestisci i turni di straordinario in corso o completati.</CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <div className="border rounded-lg overflow-x-auto">
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>Data</TableHead>
                                                    <TableHead>Inizio</TableHead>
                                                    <TableHead>Fine</TableHead>
                                                    <TableHead>Stato</TableHead>
                                                    <TableHead className="text-right">Azioni</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {pendingOvertimeShifts.map((shift) => (
                                                    <TableRow key={shift.id}>
                                                        <TableCell className="whitespace-nowrap">{formatDate(shift.date)}</TableCell>
                                                        <TableCell className="whitespace-nowrap">{shift.events.find(e => e.type === 'entrata') ? format(shift.events.find(e => e.type === 'entrata')!.timestamp.toDate(), 'HH:mm') : '--:--'}</TableCell>
                                                        <TableCell className="whitespace-nowrap">{shift.events.find(e => e.type === 'uscita') ? format(shift.events.find(e => e.type === 'uscita')!.timestamp.toDate(), 'HH:mm') : '--:--'}</TableCell>
                                                        <TableCell className="whitespace-nowrap">
                                                            <Badge variant={
                                                                shift.status === 'in_attesa_di_approvazione' ? 'default'
                                                                : shift.status === 'in_corso' ? 'outline'
                                                                : 'destructive'
                                                            } className={cn(
                                                                shift.status === 'in_attesa_di_approvazione' && 'bg-yellow-500 text-white',
                                                                shift.status === 'in_corso' && 'bg-blue-500 text-white'
                                                            )}>
                                                            {shift.status.replace(/_/g, ' ')}
                                                            </Badge>
                                                        </TableCell>
                                                        <TableCell className="text-right whitespace-nowrap">
                                                            <Button variant="ghost" size="icon" onClick={() => handleOpenDetailDialog({ ...shift, itemType: 'overtime' })}>
                                                                <Eye className="h-5 w-5" />
                                                            </Button>
                                                            <Button variant="ghost" size="icon" onClick={() => { setOvertimeShiftToDelete(shift); setIsConfirmingOvertimeDelete(true); }}>
                                                                <Trash2 className="h-5 w-5 text-destructive" />
                                                            </Button>
                                                        </TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                        </Table>
                                    </div>
                                </CardContent>
                            </Card>
                        )}

                        {/* Stato vuoto quando non c'è nulla in attesa */}
                        {pendingShifts.length === 0 && pendingOvertimeShifts.length === 0 && pendingRequests.length === 0 && (
                            <Card>
                                <CardContent className="flex flex-col items-center justify-center py-12">
                                    <CheckCircle className="h-12 w-12 text-green-500 mb-3 opacity-30" />
                                    <p className="text-base font-semibold text-foreground">Nessuna timbratura o richiesta in sospeso.</p>
                                    <p className="text-xs text-muted-foreground mt-1">Tutte le timbrature, turni e richieste sono stati approvati o gestiti.</p>
                                </CardContent>
                            </Card>
                        )}
                    </div>

                    <Card>
                        <CardHeader>
                            <CardTitle>Riepilogo Turni Approvati</CardTitle>
                            <CardDescription>Visualizza e modifica i turni già confermati.</CardDescription>
                        </CardHeader>
                        <CardContent>
                             {historicalShifts.length === 0 ? (
                                <p className="text-sm text-muted-foreground text-center py-8">Nessun turno approvato.</p>
                            ) : (
                                <div className="border rounded-lg overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead className="whitespace-nowrap">Data</TableHead>
                                                <TableHead className="whitespace-nowrap">Timbrature</TableHead>
                                                <TableHead className="whitespace-nowrap">Durata Effettiva</TableHead>
                                                <TableHead className="whitespace-nowrap">Ore Contabili</TableHead>
                                                <TableHead className="whitespace-nowrap">Stato</TableHead>
                                                <TableHead className="text-right whitespace-nowrap">Azioni</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                       <TableBody>
                                             {historicalShifts.map((shift, index) => {
                                                if (shift.itemType === 'request') {
                                                    const reqItem = shift.requestData;
                                                    const startDate = reqItem.startDate?.toDate ? reqItem.startDate.toDate() : shift.date;
                                                    const endDate = reqItem.endDate?.toDate ? reqItem.endDate.toDate() : startDate;
                                                    const isMultiDay = !isSameDay(startDate, endDate);
                                                    const startDateStr = format(startDate, 'yyyy-MM-dd');

                                                    // Controlla se questa giornata è stata recuperata da un turno svolto in altra data
                                                    const recoveryShiftForDate = allShifts.find(s => {
                                                        const entry = s.events.find(e => e.type === 'entrata');
                                                        return entry?.makeupOfDay === startDateStr;
                                                    });
                                                    const isDateRecovered = Boolean(recoveryShiftForDate);
                                                    let recoveryDateFormatted = '';
                                                    if (isDateRecovered && recoveryShiftForDate) {
                                                        const rDate = recoveryShiftForDate.events[0]?.timestamp?.toDate 
                                                            ? recoveryShiftForDate.events[0].timestamp.toDate() 
                                                            : recoveryShiftForDate.date;
                                                        recoveryDateFormatted = format(rDate, 'd MMMM', { locale: it });
                                                    }

                                                    return (
                                                        <TableRow key={`req-${reqItem.id}-${index}`}>
                                                            <TableCell className="whitespace-nowrap font-medium">
                                                                {isMultiDay ? `${format(startDate, 'dd/MM/yyyy')} - ${format(endDate, 'dd/MM/yyyy')}` : formatDate(startDate)}
                                                            </TableCell>
                                                            <TableCell className="text-xs max-w-[450px]">
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    {reqItem.type === 'assenza' && isDateRecovered ? (
                                                                        <Badge variant="outline" className="bg-emerald-100 text-emerald-800 border-emerald-300 font-bold flex items-center gap-1">
                                                                            <CheckCircle2 className="h-3 w-3" /> Turno Recuperato
                                                                        </Badge>
                                                                    ) : (
                                                                        <Badge variant="outline" className={cn(
                                                                            reqItem.type === 'ferie' && 'bg-blue-100 text-blue-700 border-blue-200 font-semibold',
                                                                            reqItem.type === 'malattia' && 'bg-amber-100 text-amber-700 border-amber-200 font-semibold',
                                                                            reqItem.type === 'permesso' && 'bg-purple-100 text-purple-700 border-purple-200 font-semibold',
                                                                            reqItem.type === 'assenza' && 'bg-red-100 text-red-700 border-red-200 font-semibold',
                                                                            reqItem.type === 'straordinario' && 'bg-orange-100 text-orange-700 border-orange-200 font-semibold',
                                                                            reqItem.type === 'anticipo' && 'bg-emerald-100 text-emerald-800 border-emerald-300 font-semibold',
                                                                            reqItem.type === 'festivita' && 'bg-indigo-100 text-indigo-800 border-indigo-300 font-bold'
                                                                        )}>
                                                                            {reqItem.type === 'recupero_straordinari' ? 'Recupero Straordinari' : 
                                                                             reqItem.type === 'anticipo' ? 'Anticipo Stipendio' : 
                                                                             reqItem.type === 'festivita' ? (reqItem.festivitaSubType === 'non_goduta' ? '🎉 Festività Non Goduta' : '🎉 Festività Goduta') :
                                                                             (reqItem.type.charAt(0).toUpperCase() + reqItem.type.slice(1))}
                                                                        </Badge>
                                                                    )}

                                                                    {reqItem.type === 'assenza' && isDateRecovered ? (
                                                                        <span className="font-semibold text-emerald-700 text-xs">
                                                                            Recuperato il giorno {recoveryDateFormatted || 'successivo'}
                                                                        </span>
                                                                    ) : reqItem.type === 'anticipo' ? (
                                                                        <span className="font-semibold text-emerald-700 text-xs">
                                                                            Il giorno {format(startDate, 'd MMMM', { locale: it })} è stato dato l'anticipo di € {(reqItem.amount || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                                        </span>
                                                                    ) : reqItem.type === 'festivita' ? (
                                                                        <span className={cn("font-semibold text-xs", reqItem.isPaid !== false ? "text-indigo-700 dark:text-indigo-300" : "text-muted-foreground")}>
                                                                            {reqItem.holidayName || getHolidayName(startDate) || 'Festività'} — {reqItem.isPaid !== false ? `Contabilizzata: € ${(reqItem.amount || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Non contabilizzata (€ 0,00)'}
                                                                        </span>
                                                                    ) : reqItem.reason ? (
                                                                        <span className="italic text-muted-foreground text-xs truncate max-w-[200px]">"{reqItem.reason}"</span>
                                                                    ) : null}
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="whitespace-nowrap font-semibold">
                                                                {reqItem.type === 'anticipo' ? (
                                                                    <span className="text-rose-600">- € {(reqItem.amount || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                                                ) : reqItem.type === 'festivita' ? (
                                                                    <span className={reqItem.isPaid !== false ? "text-indigo-700 dark:text-indigo-300 font-bold" : "text-muted-foreground"}>
                                                                        {reqItem.isPaid !== false ? `${reqItem.hours || 1}h` : '0h'}
                                                                    </span>
                                                                ) : reqItem.type === 'assenza' && isDateRecovered ? (
                                                                    <span className="text-emerald-700">{reqItem.hours || 4}h (Recuperate)</span>
                                                                ) : reqItem.hours ? (
                                                                    `${reqItem.hours}h`
                                                                ) : '1 giorno'}
                                                            </TableCell>
                                                            <TableCell className="whitespace-nowrap text-xs">
                                                                {reqItem.type === 'anticipo' ? (
                                                                    <span className="text-emerald-700 font-bold">Scalato</span>
                                                                ) : reqItem.type === 'festivita' ? (
                                                                    <span className={cn("font-bold", reqItem.isPaid !== false ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}>
                                                                        + € {(reqItem.isPaid !== false ? (reqItem.amount || 0) : 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                                    </span>
                                                                ) : reqItem.type === 'assenza' && isDateRecovered ? (
                                                                    <span className="text-emerald-700 font-bold">{reqItem.hours || 4}h</span>
                                                                ) : reqItem.hours ? (
                                                                    `${reqItem.hours}h`
                                                                ) : (reqItem.type === 'ferie' || reqItem.type === 'malattia' ? '1 gg' : '-')}
                                                            </TableCell>
                                                            <TableCell className="whitespace-nowrap">
                                                                <Badge variant="secondary" className={cn(
                                                                    reqItem.type === 'assenza' && isDateRecovered
                                                                        ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                                                                        : reqItem.type === 'festivita' && reqItem.isPaid === false
                                                                        ? 'bg-slate-100 text-slate-600 border-slate-200'
                                                                        : 'bg-green-100 text-green-700 border-green-200'
                                                                )}>
                                                                    {reqItem.type === 'assenza' && isDateRecovered
                                                                        ? 'Recuperato'
                                                                        : reqItem.type === 'festivita'
                                                                        ? (reqItem.isPaid !== false ? 'Contabilizzata' : 'Non Pagata (0€)')
                                                                        : 'Approvato'}
                                                                </Badge>
                                                            </TableCell>
                                                            <TableCell className="text-right whitespace-nowrap">
                                                                <Button variant="ghost" size="icon" onClick={() => handleOpenRequestEditDialog(reqItem)} title="Visualizza e modifica assenza / richiesta">
                                                                    <Eye className="h-5 w-5" />
                                                                </Button>
                                                                <Button variant="ghost" size="icon" onClick={() => handleDeleteRequest(reqItem.id)}>
                                                                    <Trash2 className="h-4 w-4 text-destructive" />
                                                                </Button>
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                }

                                                const isRegular = shift.itemType === 'regular';
                                                const date = isRegular ? (shift as Shift).date : (shift as StraordinarioShift).date;
                                                const dateObj = date instanceof Date ? date : (date as Timestamp).toDate();
                                                const note = dailyNotes.find(n => isSameDay(parse(n.date, 'yyyy-MM-dd', new Date()), dateObj));

                                                let timbratureNode: React.ReactNode = null;
                                                let effectiveDurationString = '';
                                                let accountingHoursString = '';

                                                if (!operator) return null;

                                                if (isRegular) {
                                                    const regularShift = shift as Shift;
                                                    const sortedEvents = [...regularShift.events].sort((a, b) => a.timestamp.toMillis() - b.timestamp.toMillis());
                                                    
                                                    const clockInEvent = sortedEvents.find(e => e.type === 'entrata');
                                                    const isMakeupShift = Boolean(clockInEvent?.makeupOfDay);
                                                    let makeupForDayFormatted = '';
                                                    if (isMakeupShift && clockInEvent?.makeupOfDay) {
                                                        try {
                                                            makeupForDayFormatted = format(parse(clockInEvent.makeupOfDay, 'yyyy-MM-dd', new Date()), 'd MMMM', { locale: it });
                                                        } catch (e) {
                                                            makeupForDayFormatted = clockInEvent.makeupOfDay;
                                                        }
                                                    }
                                                    const dayToUseDate = clockInEvent?.makeupOfDay ? parse(clockInEvent.makeupOfDay, 'yyyy-MM-dd', new Date()) : regularShift.date;
                                                    const schedule = getScheduleForDate(operator, dayToUseDate);
                                                    
                                                    const { ordinary, overtime, leave, worked, calculationStart, calculationEnd } = calculateHours(regularShift, schedule, regularShift.ignoreContractualStart, operator);
                                                    const hasManualStart = Boolean(clockInEvent?.manualReferenceStart);
                                                    const hasManualEnd = Boolean(clockInEvent?.manualReferenceEnd || sortedEvents.find(ev => ev.type === 'uscita')?.manualReferenceEnd);
                                                    
                                                    effectiveDurationString = formatMinutes(worked);

                                                    timbratureNode = (
                                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                                            {sortedEvents.map((e, idx) => {
                                                                const originalTime = format(e.timestamp.toDate(), 'HH:mm');
                                                                let referenceTime = '';
                                                                let isManualRef = false;
                                                                
                                                                if (e.type === 'entrata' && calculationStart) {
                                                                    referenceTime = `(${format(calculationStart, 'HH:mm')})`;
                                                                    isManualRef = hasManualStart;
                                                                } else if (e.type === 'uscita' && calculationEnd) {
                                                                    referenceTime = `(${format(calculationEnd, 'HH:mm')})`;
                                                                    isManualRef = hasManualEnd;
                                                                }
                                                                const typeFormatted = e.type.charAt(0).toUpperCase() + e.type.slice(1).replace('_', ' ');

                                                                return (
                                                                    <span key={idx} className="inline-flex items-baseline gap-1">
                                                                        <span>
                                                                            {typeFormatted}: <strong>{originalTime}</strong>{' '}
                                                                            {referenceTime && (
                                                                                <span className={cn(isManualRef && "text-indigo-600 dark:text-indigo-400 font-semibold")} title={isManualRef ? 'Orario di riferimento impostato manualmente (senza arrotondamenti :00/:30)' : undefined}>
                                                                                    {referenceTime}
                                                                                </span>
                                                                            )}
                                                                        </span>
                                                                        {(e.type === 'entrata' || e.type === 'uscita') && (e.isRectified || e.rectificationStatus === 'approvata' || e.originalTime) && (
                                                                            <span className="text-purple-600 dark:text-purple-400 font-semibold text-[10px] bg-purple-500/10 px-1 py-0.5 rounded">
                                                                                Rettificata{e.originalTime ? ` (era ${e.originalTime})` : ''}
                                                                            </span>
                                                                        )}
                                                                        {idx < sortedEvents.length - 1 && <span className="text-muted-foreground ml-1">|</span>}
                                                                    </span>
                                                                );
                                                            })}
                                                            {isMakeupShift && (
                                                                <Badge variant="outline" className="bg-purple-100 text-purple-800 border-purple-300 font-bold text-[10px] ml-1.5 flex items-center gap-1">
                                                                    <Clock className="h-3 w-3" /> Recupero del {makeupForDayFormatted}
                                                                </Badge>
                                                            )}
                                                        </div>
                                                    );
                                                    
                                                    const parts = [];
                                                    if (ordinary > 0) {
                                                        if (isMakeupShift) {
                                                            parts.push(`${ordinary}h ordinarie (Recupero del ${makeupForDayFormatted})`);
                                                        } else {
                                                            parts.push(`${ordinary}h ordinarie`);
                                                        }
                                                    }
                                                    
                                                    const associatedLeaveRequest = approvedRequests.find(r => r.associatedShiftId === regularShift.id && r.type === 'permesso');
                                                    if (associatedLeaveRequest?.hours) {
                                                         parts.push(`${associatedLeaveRequest.hours}h permesso`);
                                                    }

                                                    const associatedRecuperoRequest = approvedRequests.find(r => r.associatedShiftId === regularShift.id && r.type === 'recupero_straordinari');
                                                    if (associatedRecuperoRequest?.hours) {
                                                         parts.push(`${associatedRecuperoRequest.hours}h recupero straordinari`);
                                                    }
                                                    
                                                    if (overtime > 0) parts.push(`${overtime}h straordinarie`);

                                                    accountingHoursString = parts.length > 0 ? parts.join(', ') : '0h';

                                                } else { // Overtime shift
                                                    const overtimeShift = shift as StraordinarioShift;
                                                    const approvedHours = overtimeShift.approvedHours ?? calculatePureOvertime(overtimeShift, operator);

                                                    const sortedEvents = [...overtimeShift.events].sort((a, b) => a.timestamp.toMillis() - b.timestamp.toMillis());

                                                    const shiftDate = overtimeShift.date.toDate();
                                                    const schedule = getScheduleForDate(operator, shiftDate);
                                                    const { calculationStart, calculationEnd } = calculateShiftDetails(getOvertimeEventsWithManualRef(overtimeShift), schedule, false, operator);
                                                    const hasManualStart = Boolean(overtimeShift.manualReferenceStart);
                                                    const hasManualEnd = Boolean(overtimeShift.manualReferenceEnd);
                                                    
                                                    timbratureNode = (
                                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                                            {sortedEvents.map((e, idx) => {
                                                                const originalTime = format(e.timestamp.toDate(), 'HH:mm');
                                                                let referenceTime = '';
                                                                let isManualRef = false;
                                                                if (e.type === 'entrata' && calculationStart) {
                                                                    referenceTime = `(${format(calculationStart, 'HH:mm')})`;
                                                                    isManualRef = hasManualStart;
                                                                } else if (e.type === 'uscita' && calculationEnd) {
                                                                    referenceTime = `(${format(calculationEnd, 'HH:mm')})`;
                                                                    isManualRef = hasManualEnd;
                                                                }
                                                                const typeFormatted = e.type.charAt(0).toUpperCase() + e.type.slice(1).replace('_', ' ');

                                                                return (
                                                                    <span key={idx} className="inline-flex items-baseline gap-1">
                                                                        <span>
                                                                            {typeFormatted}: <strong>{originalTime}</strong>{' '}
                                                                            {referenceTime && (
                                                                                <span className={cn(isManualRef && "text-indigo-600 dark:text-indigo-400 font-semibold")} title={isManualRef ? 'Orario di riferimento impostato manualmente (senza arrotondamenti :00/:30)' : undefined}>
                                                                                    {referenceTime}
                                                                                </span>
                                                                            )}
                                                                        </span>
                                                                        {(e.type === 'entrata' || e.type === 'uscita') && (e.isRectified || e.rectificationStatus === 'approvata' || e.originalTime) && (
                                                                            <span className="text-purple-600 dark:text-purple-400 font-semibold text-[10px] bg-purple-500/10 px-1 py-0.5 rounded">
                                                                                Rettificata{e.originalTime ? ` (era ${e.originalTime})` : ''}
                                                                            </span>
                                                                        )}
                                                                        {idx < sortedEvents.length - 1 && <span className="text-muted-foreground ml-1">|</span>}
                                                                    </span>
                                                                );
                                                            })}
                                                        </div>
                                                    );
                                                    
                                                    const { workedMinutes } = getShiftDurations(overtimeShift.events);
                                                    effectiveDurationString = formatMinutes(workedMinutes);
                                                    accountingHoursString = `${approvedHours}h straordinarie`;
                                                }

                                                return (
                                                    <TableRow key={`${shift.id}-${index}`}>
                                                        <TableCell className="whitespace-nowrap">{formatDate(date)}</TableCell>
                                                        <TableCell className="text-xs max-w-[450px]">{timbratureNode}</TableCell>
                                                        <TableCell className="whitespace-nowrap">{effectiveDurationString}</TableCell>
                                                        <TableCell className="whitespace-nowrap text-xs">{accountingHoursString}</TableCell>
                                                        <TableCell className="whitespace-nowrap">
                                                            <Badge variant={shift.status === 'confermato' || shift.status === 'approvato' ? 'secondary' : 'destructive'}>
                                                                {shift.status.charAt(0).toUpperCase() + shift.status.slice(1).replace('_', ' ')}
                                                            </Badge>
                                                        </TableCell>
                                                        <TableCell className="text-right whitespace-nowrap">
                                                            <Button variant="ghost" size="icon" onClick={() => { setEditingNote({ date: dateObj, currentNote: note?.note || '' }); setNoteContent(note?.note || ''); }}>
                                                                <FileText className={cn('h-5 w-5', note ? 'text-green-500' : 'text-foreground')}/>
                                                            </Button>
                                                            <Button variant="ghost" size="icon" onClick={() => handleOpenDetailDialog(shift)}>
                                                                <Eye className="h-5 w-5" />
                                                            </Button>
                                                            <Button 
                                                                variant="ghost" 
                                                                size="icon" 
                                                                title="Elimina turno"
                                                                onClick={() => {
                                                                    if (isRegular) {
                                                                        setShiftToDelete(shift as Shift);
                                                                        setIsConfirmingDelete(true);
                                                                    } else {
                                                                        setOvertimeShiftToDelete(shift as StraordinarioShift);
                                                                        setIsConfirmingOvertimeDelete(true);
                                                                    }
                                                                }}
                                                            >
                                                                <Trash2 className="h-4 w-4 text-destructive" />
                                                            </Button>
                                                        </TableCell>
                                                    </TableRow>
                                                )
                                            })}
                                        </TableBody>
                                    </Table>
                                </div>
                            )}
                        </CardContent>
                        
                    </Card>
                </TabsContent>

                <TabsContent value="report">
                    <div className="space-y-6">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Riepilogo Mensile</h2>
                                <p className="text-xs sm:text-sm text-muted-foreground">Analisi delle ore e dei costi per {format(currentMonth, 'MMMM yyyy', { locale: it })}</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                <div className="flex items-center gap-1 bg-background border rounded-md p-0.5 sm:p-1">
                                    <Button variant="ghost" size="icon" className="h-7 w-7 sm:h-8 sm:w-8" onClick={() => handleMonthChange('prev')}><ChevronLeft className="h-4 w-4" /></Button>
                                    <div className="px-2 sm:px-3 py-1 text-xs sm:text-sm font-medium min-w-[100px] sm:min-w-[120px] text-center capitalize">
                                        {format(currentMonth, 'MMMM yyyy', { locale: it })}
                                    </div>
                                    <Button variant="ghost" size="icon" className="h-7 w-7 sm:h-8 sm:w-8" onClick={() => handleMonthChange('next')}><ChevronRight className="h-4 w-4" /></Button>
                                </div>
                                <Button variant="outline" size="sm" className="h-8 text-xs px-2 sm:px-3" onClick={() => handleMonthChange('current')}><CalendarIcon className="mr-1.5 h-3.5 w-3.5" /> Oggi</Button>
                                <Button variant="outline" size="sm" className="h-8 text-xs px-2 sm:px-3" onClick={handleDownloadPdf} disabled={isDownloading}>
                                    {isDownloading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1.5 h-3.5 w-3.5" />}
                                    PDF
                                </Button>
                                <Button variant="outline" size="sm" className="h-8 text-xs px-2 sm:px-3" onClick={handleOpenPrintPreview}>
                                    <Printer className="mr-1.5 h-3.5 w-3.5" />
                                    Stampa
                                </Button>
                                <Button variant="destructive" size="sm" className="h-8 text-xs px-2 sm:px-3" onClick={() => setIsCleanConfirmOpen(true)}><Trash2 className="mr-1.5 h-3.5 w-3.5" /> Pulisci</Button>
                            </div>
                        </div>

                        {(() => {
                            const finalFerieDays = monthlySummary.ferieDays ?? 0;
                            const finalFerieHours = monthlySummary.ferieHours ?? 0;
                            const finalPermessoHours = monthlySummary.permessoHours ?? 0;
                            const finalMalattiaDays = monthlySummary.malattiaDays ?? 0;
                            const finalAbsenceDays = monthlySummary.absenceDays ?? 0;

                            const festivitaCost = monthlySummary.festivitaCost || 0;
                            const ordinaryCost = (operator.salaryType === 'fixed'
                                ? (operator.fixedSalary || 0)
                                : (monthlySummary.ordinaryHours || 0) * (operator.hourlyRate || 0)) + festivitaCost;
                            const overtimeCost = (monthlySummary.overtimeHours || 0) * (operator.overtimeRate || 0);
                            const ferieCost = monthlySummary.ferieCost || 0;
                            const permessoCost = monthlySummary.permessoCost || 0;
                            const malattiaCost = monthlySummary.malattiaCost || 0;
                            
                            const anticipiRequests = (approvedRequests || []).filter(r => {
                                if (r.type !== 'anticipo') return false;
                                const s = r.startDate?.toDate ? r.startDate.toDate() : (r.startDate instanceof Date ? r.startDate : null);
                                return s ? isWithinInterval(s, { start: startOfMonth(currentMonth), end: endOfMonth(currentMonth) }) : false;
                            });
                            const anticipiAmount = anticipiRequests.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

                            let totalDue: number;
                            if (operator.salaryType === 'fixed') {
                                totalDue = (operator.fixedSalary || 0) + festivitaCost + overtimeCost + malattiaCost + ferieCost + permessoCost;
                            } else {
                                totalDue = ordinaryCost + overtimeCost + malattiaCost + ferieCost + permessoCost;
                            }
                            totalDue = Math.max(0, totalDue - anticipiAmount);

                            return (
                                <div className="space-y-6">
                                    <div className={cn("grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5", anticipiAmount > 0 ? "lg:grid-cols-8" : "lg:grid-cols-7")}>
                                        <SummaryCard 
                                            title="Ore Ordinarie" 
                                            value={`${monthlySummary.ordinaryWorkedDays ?? 0} GG`} 
                                            cost={operator.salaryType === 'fixed' 
                                                ? `Fisso: ${((operator.fixedSalary || 0) + festivitaCost).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}`
                                                : ordinaryCost.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}
                                            subtext={festivitaCost > 0 ? `Ore: ${monthlySummary.ordinaryHours || 0}h (+ € ${festivitaCost.toFixed(2)} festività)` : `Ore totali: ${monthlySummary.ordinaryHours || 0}h effettuate`}
                                            icon={Clock}
                                            className="bg-primary/5 border-primary/20"
                                        />
                                        <SummaryCard 
                                            title="Straordinari" 
                                            value={`${monthlySummary.overtimeHours || 0} Ore`} 
                                            cost={overtimeCost.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}
                                            subtext={`Ore totali: ${monthlySummary.overtimeHours || 0}h effettuate`}
                                            icon={Plus} 
                                            className="bg-amber-500/5 border-amber-500/20"
                                        />
                                        <SummaryCard
                                            title="Ferie"
                                            value={`${finalFerieDays} GG`}
                                            cost={ferieCost.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}
                                            subtext={`Ore totali: ${finalFerieHours}h effettuate`}
                                            extraContent={
                                                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                                    <span className="inline-flex items-center gap-1 rounded bg-rose-600/10 text-rose-700 dark:text-rose-300 px-1.5 py-0.5 text-[10px] font-bold">
                                                        Residue: {formatFerieHoursWithDays((operator as any).ferieBalance || 0, operator)}
                                                    </span>
                                                    {(operator as any).leaveBalancePeriod && (
                                                        <span className="inline-flex items-center rounded bg-muted text-muted-foreground px-1.5 py-0.5 text-[9px] font-semibold">
                                                            Ced. {(operator as any).leaveBalancePeriod}
                                                        </span>
                                                    )}
                                                </div>
                                            }
                                            actionButton={
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-5 w-5 text-blue-600 hover:bg-blue-500/10"
                                                    onClick={handleOpenLeaveBalanceDialog}
                                                    title="Modifica saldo ferie e maturazione mensile"
                                                >
                                                    <Pencil className="h-3 w-3" />
                                                </Button>
                                            }
                                            icon={Plane}
                                            className="bg-blue-500/5 border-blue-500/20"
                                        />
                                        <SummaryCard
                                            title="Permessi"
                                            value={`${finalPermessoHours} Ore`}
                                            cost={permessoCost.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}
                                            subtext={
                                                ((monthlySummary.recuperoStraordinariHours || 0) > 0 || monthlySummary.isPermessoDeductedFromOvertime)
                                                    ? `Ore totali: ${finalPermessoHours}h (scalati ${monthlySummary.recuperoStraordinariHours || 0}h)`
                                                    : `Ore totali: ${finalPermessoHours}h effettuate`
                                            }
                                            extraContent={
                                                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                                    <span className="inline-flex items-center rounded bg-amber-600/10 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 text-[10px] font-bold">
                                                        Ex.Fest.: {roundLeaveValue((operator as any).permessiBalance || 0)} h
                                                    </span>
                                                    <span className="inline-flex items-center rounded bg-blue-600/10 text-blue-700 dark:text-blue-300 px-1.5 py-0.5 text-[10px] font-bold">
                                                        ROL/PAR: {roundLeaveValue((operator as any).rolBalance || 0)} h
                                                    </span>
                                                    <span className="inline-flex items-center rounded bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 text-[10px] font-bold">
                                                        Banca Ore: {roundLeaveValue((operator as any).bancaOreBalance || 0)} h
                                                    </span>
                                                </div>
                                            }
                                            actionButton={
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-5 w-5 text-purple-600 hover:bg-purple-500/10"
                                                    onClick={handleOpenLeaveBalanceDialog}
                                                    title="Modifica saldo permessi e maturazione mensile"
                                                >
                                                    <Pencil className="h-3 w-3" />
                                                </Button>
                                            }
                                            icon={UserCheck}
                                            className="bg-purple-500/5 border-purple-500/20"
                                        />
                                        <SummaryCard
                                            title="Malattia"
                                            value={`${finalMalattiaDays} GG`}
                                            cost={malattiaCost.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}
                                            subtext={`Ore totali: ${(monthlySummary.malattiaDays || 0) * 8}h effettuate`}
                                            icon={Stethoscope}
                                            className={finalMalattiaDays > 0 ? "bg-red-500/10 border-red-500/40 text-red-700 dark:text-red-400" : "bg-rose-500/5 border-rose-500/20"}
                                        />
                                        <SummaryCard
                                            title="Assenze"
                                            value={`${finalAbsenceDays} GG`}
                                            cost="Non retribuite"
                                            costClassName={cn("text-base font-semibold", finalAbsenceDays > 0 ? "text-red-600 dark:text-red-400" : "text-muted-foreground")}
                                            subtext="Giorni di assenza registrati"
                                            icon={AlertTriangle}
                                            className={finalAbsenceDays > 0 ? "bg-red-500/10 border-red-500/40" : "bg-red-500/5 border-red-500/20"}
                                        />
                                        {anticipiAmount > 0 && (
                                            <SummaryCard 
                                                title="Anticipi Scalati" 
                                                value={`${anticipiRequests.length} ${anticipiRequests.length === 1 ? 'Erogato' : 'Erogati'}`} 
                                                cost={`- ${anticipiAmount.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}`}
                                                costClassName="text-base font-bold text-rose-600 dark:text-rose-400"
                                                subtext={anticipiRequests.map(a => {
                                                    const s = a.startDate?.toDate ? a.startDate.toDate() : (a.startDate instanceof Date ? a.startDate : null);
                                                    return s ? `Giorno ${format(s, 'd')}: € ${(Number(a.amount) || 0).toFixed(0)}` : `€ ${(Number(a.amount) || 0).toFixed(0)}`;
                                                }).join(', ')}
                                                icon={Banknote} 
                                                className="bg-rose-500/10 border-rose-500/30"
                                            />
                                        )}
                                        <SummaryCard 
                                            title="Costo Stimato" 
                                            value="Totale Mese" 
                                            cost={totalDue.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}
                                            costClassName="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400"
                                            subtext={anticipiAmount > 0 ? `Al netto di € ${anticipiAmount.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} di anticipo` : "Ord., stra., ferie, perm. e mal."}
                                            icon={Euro}
                                            className="bg-emerald-500/10 border-emerald-500/30"
                                        />
                                    </div>

                                    <Card>
                                        <CardHeader>
                                            <div className="flex items-center justify-between">
                                                <div>
                                                    <CardTitle className="text-xl font-semibold">Dettaglio Giornaliero</CardTitle>
                                                    <CardDescription>Resoconto puntuale di ogni giornata del mese con timbrature e giustificativi</CardDescription>
                                                </div>
                                                <Badge variant="outline" className="font-mono">{monthlySummary.ordinaryWorkedDays ?? 0} gg Ordinari Lavorati</Badge>
                                            </div>
                                        </CardHeader>
                                        <CardContent>
                                            {dailyDetails.length > 0 ? (
                                                <div className="space-y-3">
                                                    {dailyDetails.map(detail => {
                                                        const isSundayDay = getDay(detail.date) === 0;
                                                        
                                                        const firstEv = detail.shift?.events?.[0];
                                                        const firstEvDate = firstEv?.timestamp?.toDate ? firstEv.timestamp.toDate() : (firstEv?.timestamp instanceof Date ? firstEv.timestamp : null);
                                                        const performedOnDate = firstEvDate && !isSameDay(firstEvDate, detail.date)
                                                             ? format(firstEvDate, 'PPP', { locale: it }) 
                                                             : null;
                                                             
                                                        if (detail.status === 'recupero_effettuato') {
                                                            return (
                                                                <div key={detail.date.toISOString()} className={cn("border rounded-lg p-3", isSundayDay && "border-red-500/30 bg-red-500/5")}>
                                                                    <div className="flex justify-between items-start">
                                                                        <h4 className={cn("font-bold text-base capitalize flex items-center gap-3", isSundayDay && "text-red-600")}>
                                                                            {format(detail.date, 'eeee dd MMMM yyyy', { locale: it })}
                                                                        </h4>
                                                                        {detail.request && (
                                                                            <div className="flex items-center gap-1">
                                                                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleOpenRequestEditDialog(detail.request!)} title="Visualizza e modifica recupero / assenza">
                                                                                    <Eye className="h-4 w-4" />
                                                                                </Button>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                    <div className="border-b my-2"></div>
                                                                    <p className="text-muted-foreground italic text-sm">
                                                                        {detail.makeupPerformedFor 
                                                                            ? `Effettuato turno di recupero (vedi ${detail.makeupPerformedFor})`
                                                                            : detail.shift?.recuperoHours 
                                                                            ? `Recuperate ${detail.shift.recuperoHours}h ordinarie dagli straordinari`
                                                                            : 'Turno recuperato'}
                                                                    </p>
                                                                </div>
                                                            );
                                                        }
                                                             
                                                        return (
                                                            <div key={detail.date.toISOString()} className={cn("border rounded-lg p-3.5 space-y-2", isSundayDay && "border-red-500/30 bg-red-500/5")}>
                                                                <div className="flex justify-between items-start">
                                                                    <h4 className={cn("font-bold text-base capitalize flex items-center gap-2", isSundayDay && "text-red-600")}>
                                                                        {format(detail.date, 'eeee dd MMMM yyyy', { locale: it })}
                                                                    </h4>
                                                                    <div className="flex items-center gap-1">
                                                                        {!detail.shift && !detail.request && (
                                                                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setAddRequestContext({ date: detail.date, type: 'ferie' })}>
                                                                                <PlusCircle className="h-4 w-4 text-primary" />
                                                                            </Button>
                                                                        )}
                                                                        {detail.request && (
                                                                            <>
                                                                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleOpenRequestEditDialog(detail.request!)} title="Visualizza e modifica assenza / richiesta">
                                                                                    <Eye className="h-4 w-4" />
                                                                                </Button>
                                                                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setRequestToDelete(detail.request)}>
                                                                                    <Trash2 className="h-4 w-4 text-destructive" />
                                                                                </Button>
                                                                            </>
                                                                        )}
                                                                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleEditNoteClick(detail)}>
                                                                            <FileText className={cn('h-4 w-4', detail.note ? 'text-green-500' : 'text-muted-foreground')} />
                                                                        </Button>
                                                                    </div>
                                                                </div>
                                                                
                                                                {performedOnDate && (
                                                                    <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 font-semibold flex items-center gap-2">
                                                                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                                                                        <span>Recupero eseguito il {performedOnDate}</span>
                                                                    </div>
                                                                )}
                                                                {detail.makeupActivityFor && detail.makeupActivityFor.length > 0 && (
                                                                    <div className="p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 text-xs text-purple-900 dark:text-purple-200 font-semibold space-y-1">
                                                                        <div className="flex items-center gap-1.5 font-bold text-purple-700 dark:text-purple-300">
                                                                            <Clock className="h-4 w-4" />
                                                                            <span>Turno di recupero svolto oggi: {detail.makeupPerformedHours ? `${detail.makeupPerformedHours}h` : '4h'} per il {detail.makeupActivityFor.join(', ')}</span>
                                                                        </div>
                                                                        <p className="text-[11px] text-purple-700/80 font-normal">
                                                                            Le ore di questo recupero sono accreditate alla presenza del {detail.makeupActivityFor.join(', ')} per azzerarne l'assenza.
                                                                        </p>
                                                                    </div>
                                                                )}

                                                                {(() => {
                                                                    const dayAnticipi = (approvedRequests || []).filter(r => {
                                                                        if (r.status !== 'approvato' || r.type !== 'anticipo') return false;
                                                                        const s = r.startDate?.toDate ? r.startDate.toDate() : (r.startDate instanceof Date ? r.startDate : null);
                                                                        return s ? isSameDay(s, detail.date) : false;
                                                                    });
                                                                    if (dayAnticipi.length === 0) return null;
                                                                    return (
                                                                        <div className="space-y-1.5 pt-1">
                                                                            {dayAnticipi.map((ant, antIdx) => (
                                                                                <div key={antIdx} className="flex items-center gap-2 p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 font-semibold">
                                                                                    <Banknote className="h-4 w-4 text-emerald-600 shrink-0" />
                                                                                    <span>Anticipo stipendio erogato: <strong>€ {(ant.amount || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>{ant.reason ? ` (${ant.reason})` : ''}</span>
                                                                                </div>
                                                                            ))}
                                                                        </div>
                                                                    );
                                                                })()}

                                                                <div className="border-b"></div>
                                                                
                                                                {detail.status === 'ferie' ? (
                                                                    <p className="text-muted-foreground font-semibold text-sm">Giorno di Ferie</p>
                                                                ) : detail.note && !detail.shift ? (
                                                                    <p className="text-muted-foreground font-semibold italic text-sm">"{detail.note.note}"</p>
                                                                ) : detail.status === 'riposo' ? (
                                                                    <p className="text-muted-foreground font-semibold text-sm">Giorno di Riposo</p>
                                                                ) : null}

                                                                {detail.shift && detail.shift.allShifts ? (
                                                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm pt-1">
                                                                        <InfoBox label="Ore Previste" value={`${detail.shift.contractualHours}h`} />
                                                                        <InfoBox 
                                                                            label="Ore Ordinarie" 
                                                                            value={`${detail.shift.ordinaryHours}h`} 
                                                                            subtext={detail.makeupActivityFor?.length ? "(turno normale)" : undefined} 
                                                                        />
                                                                        <InfoBox label="Straordinario" value={`${detail.shift.overtimeHours}h`} /> 
                                                                        {detail.makeupActivityFor && detail.makeupActivityFor.length > 0 ? (
                                                                            <InfoBox 
                                                                                label="Ore Recupero" 
                                                                                value={`${detail.makeupPerformedHours || 4}h`} 
                                                                                subtext={`(per ${detail.makeupActivityFor.join(', ')})`} 
                                                                            />
                                                                        ) : (
                                                                            (() => {
                                                                                const dayReqs = (approvedRequests || []).filter(r => {
                                                                                    if (r.status !== 'approvato') return false;
                                                                                    if (r.type !== 'permesso' && r.type !== 'recupero_straordinari') return false;
                                                                                    const s = r.startDate?.toDate ? r.startDate.toDate() : (r.startDate instanceof Date ? r.startDate : null);
                                                                                    return s ? isSameDay(s, detail.date) : false;
                                                                                });
                                                                                const dayPermessoHours = dayReqs.reduce((max, r) => Math.max(max, r.hours || 0), 0);
                                                                                const shiftPerm = detail.shift?.permissionHours || 0;
                                                                                const finalPermesso = dayPermessoHours > 0 ? dayPermessoHours : shiftPerm;
                                                                                const isDeducted = dayReqs.some(r => r.type === 'recupero_straordinari' || r.deductFromOvertime === true);

                                                                                return (
                                                                                    <InfoBox 
                                                                                        label="Permesso" 
                                                                                        value={`${finalPermesso}h`} 
                                                                                        subtext={isDeducted && finalPermesso > 0 ? "(scalato dagli straordinari)" : undefined} 
                                                                                    />
                                                                                );
                                                                            })()
                                                                        )}
                                                                    </div>
                                                                ) : (
                                                                    !detail.note && detail.status !== 'riposo' && detail.status !== 'ferie' && (
                                                                       <p className="text-muted-foreground font-semibold text-sm">
                                                                            { detail.request?.type === 'assenza' ? 'Assenza Approvata' :
                                                                              detail.status === 'mancata_timbratura' ? '' :
                                                                              detail.status === 'malattia' ? 'Giorno di Malattia' :
                                                                              detail.status === 'festa' ? 'Giorno Festivo' :
                                                                              detail.status === 'in_corso' ? 'Turno in corso...' : ''
                                                                            }
                                                                        </p>
                                                                    )
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            ) : (
                                                <p className="text-center text-muted-foreground py-8">Nessun dato da mostrare per questo mese.</p>
                                            )}
                                        </CardContent>
                                    </Card>
                                </div>
                            );
                        })()}
                    </div>
                </TabsContent>
            </Tabs>

            {/* Dialog per Visualizzazione e Modifica Assenza / Recupero da Straordinari */}
            <ResponsiveDialog open={isAbsenceDialogOpen} onOpenChange={setIsAbsenceDialogOpen}>
                <ResponsiveDialogContent className="sm:max-w-lg">
                    <ResponsiveDialogHeader>
                        <ResponsiveDialogTitle className="flex items-center gap-2 text-lg font-bold">
                            <Eye className="h-5 w-5 text-blue-600" />
                            <span>Gestione Assenza / Giustificativo</span>
                        </ResponsiveDialogTitle>
                        {selectedRequestForEdit && (
                            <ResponsiveDialogDescription className="text-xs">
                                <strong>{format(selectedRequestForEdit.date, 'EEEE d MMMM yyyy', { locale: it })}</strong> — Operatore: {operator.firstName} {operator.lastName}
                            </ResponsiveDialogDescription>
                        )}
                    </ResponsiveDialogHeader>

                    {selectedRequestForEdit && (
                        <div className="space-y-4 py-2">
                            {/* Riepilogo e Azione Rapida Recupero dagli Straordinari */}
                            {selectedRequestForEdit.type !== 'recupero_straordinari' ? (
                                <div className="p-3.5 rounded-xl border border-purple-200 bg-purple-50 dark:bg-purple-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="space-y-0.5">
                                        <div className="flex items-center gap-1.5 font-bold text-sm text-purple-900 dark:text-purple-200">
                                            <Clock className="h-4 w-4 text-purple-700 dark:text-purple-300 shrink-0" />
                                            <span>Recupera da straordinari?</span>
                                        </div>
                                        <p className="text-xs text-purple-700 dark:text-purple-300">
                                            Se l'operatore ha svolto ore di straordinario, puoi coprire l'assenza scalando le ore dagli straordinari e conteggiandole come ordinarie.
                                        </p>
                                    </div>
                                    <Button 
                                        type="button"
                                        size="sm" 
                                        onClick={() => {
                                            setSelectedRequestForEdit(prev => prev ? ({
                                                ...prev,
                                                type: 'recupero_straordinari',
                                                deductFromOvertime: true,
                                                hours: prev.hours || 1,
                                                reason: prev.reason || 'Recuperato dagli straordinari'
                                            }) : null);
                                        }}
                                        className="bg-purple-600 hover:bg-purple-700 text-white font-bold shrink-0 shadow-sm"
                                    >
                                        <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Recupera dagli straordinari
                                    </Button>
                                </div>
                            ) : (
                                <div className="p-3.5 rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="space-y-0.5">
                                        <div className="flex items-center gap-1.5 font-bold text-sm text-emerald-900 dark:text-emerald-200">
                                            <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
                                            <span>Recupero da straordinari attivo</span>
                                        </div>
                                        <p className="text-xs text-emerald-700 dark:text-emerald-300">
                                            {selectedRequestForEdit.hours || 1}h ordinarie verranno accreditate a questa data e scalate dal monte ore straordinari.
                                        </p>
                                    </div>
                                    <Button 
                                        type="button" 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={() => {
                                            setSelectedRequestForEdit(prev => prev ? ({
                                                ...prev,
                                                type: 'assenza',
                                                deductFromOvertime: false,
                                                reason: 'Mancata timbratura approvata come assenza'
                                            }) : null);
                                        }}
                                        className="border-emerald-300 text-emerald-800 hover:bg-emerald-100 font-semibold shrink-0 text-xs"
                                    >
                                        Torna ad assenza normale
                                    </Button>
                                </div>
                            )}

                            {/* Campi di Modifica */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-semibold">Tipologia</Label>
                                    <Select 
                                        value={selectedRequestForEdit.type} 
                                        onValueChange={(val: any) => setSelectedRequestForEdit(prev => {
                                            if (!prev) return null;
                                            let nextHours = prev.hours;
                                            if (val === 'ferie' || val === 'malattia') {
                                                nextHours = 0;
                                            } else if (val === 'permesso' && (!prev.hours || prev.hours === 0)) {
                                                const sch = getScheduleForDate(operator, prev.date);
                                                nextHours = sch?.totalHours || 4;
                                            }
                                            return {
                                                ...prev,
                                                type: val,
                                                hours: nextHours,
                                                deductFromOvertime: val === 'recupero_straordinari'
                                            };
                                        })}
                                    >
                                        <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="ferie">🏖️ Ferie (Intera giornata)</SelectItem>
                                            <SelectItem value="permesso">⏱️ Permesso (Ore)</SelectItem>
                                            <SelectItem value="malattia">🤒 Malattia</SelectItem>
                                            <SelectItem value="assenza">🚫 Assenza (Non lavorato)</SelectItem>
                                            <SelectItem value="recupero_straordinari">🔄 Recupero dagli Straordinari</SelectItem>
                                            <SelectItem value="anticipo_stipendio">💶 Anticipo Stipendio</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                {selectedRequestForEdit.type === 'anticipo_stipendio' ? (
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-semibold">Importo (€)</Label>
                                        <Input 
                                            type="number" 
                                            step="10" 
                                            min="0" 
                                            className="h-9 text-xs font-bold"
                                            value={selectedRequestForEdit.amount} 
                                            onChange={(e) => setSelectedRequestForEdit(prev => prev ? ({ ...prev, amount: parseFloat(e.target.value) || 0 }) : null)} 
                                        />
                                    </div>
                                ) : (
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between">
                                            <Label className="text-xs font-semibold">
                                                Ore {selectedRequestForEdit.type === 'ferie' ? '(0 = Intera giornata)' : ''}
                                            </Label>
                                            <div className="flex items-center gap-1">
                                                <button 
                                                    type="button" 
                                                    onClick={() => setSelectedRequestForEdit(prev => prev ? ({ ...prev, hours: 1 }) : null)} 
                                                    className="text-[10px] bg-muted hover:bg-muted/80 px-1.5 py-0.5 rounded font-bold"
                                                >
                                                    1h
                                                </button>
                                                <button 
                                                    type="button" 
                                                    onClick={() => setSelectedRequestForEdit(prev => prev ? ({ ...prev, hours: 2 }) : null)} 
                                                    className="text-[10px] bg-muted hover:bg-muted/80 px-1.5 py-0.5 rounded font-bold"
                                                >
                                                    2h
                                                </button>
                                                <button 
                                                    type="button" 
                                                    onClick={() => {
                                                        const sch = getScheduleForDate(operator, selectedRequestForEdit.date);
                                                        setSelectedRequestForEdit(prev => prev ? ({ ...prev, hours: sch?.totalHours || 4 }) : null);
                                                    }} 
                                                    className="text-[10px] bg-muted hover:bg-muted/80 px-1.5 py-0.5 rounded font-bold"
                                                >
                                                    Totale ({getScheduleForDate(operator, selectedRequestForEdit.date)?.totalHours || 0}h)
                                                </button>
                                            </div>
                                        </div>
                                        <Input 
                                            type="number" 
                                            step="0.5" 
                                            min="0" 
                                            max="24" 
                                            className="h-9 text-xs font-bold"
                                            value={selectedRequestForEdit.hours} 
                                            onChange={(e) => setSelectedRequestForEdit(prev => prev ? ({ ...prev, hours: parseFloat(e.target.value) || 0 }) : null)} 
                                        />
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-semibold">Dal (Data Inizio)</Label>
                                    <Input 
                                        type="date" 
                                        className="h-9 text-xs"
                                        value={selectedRequestForEdit.startDateStr} 
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setSelectedRequestForEdit(prev => prev ? ({
                                                ...prev,
                                                startDateStr: val,
                                                endDateStr: prev.endDateStr < val ? val : prev.endDateStr
                                            }) : null);
                                        }} 
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-semibold">Al (Data Fine)</Label>
                                    <Input 
                                        type="date" 
                                        className="h-9 text-xs"
                                        value={selectedRequestForEdit.endDateStr} 
                                        min={selectedRequestForEdit.startDateStr}
                                        onChange={(e) => setSelectedRequestForEdit(prev => prev ? ({ ...prev, endDateStr: e.target.value }) : null)} 
                                    />
                                </div>
                            </div>

                            {selectedRequestForEdit.type !== 'recupero_straordinari' && selectedRequestForEdit.type !== 'anticipo_stipendio' && (
                                <div className="flex items-center justify-between p-3 rounded-lg border bg-slate-50 dark:bg-slate-900">
                                    <div className="space-y-0.5 pr-2">
                                        <Label htmlFor="edit-req-is-paid" className="font-semibold text-xs cursor-pointer">
                                            Richiesta Retribuita
                                        </Label>
                                        <p className="text-[11px] text-muted-foreground">
                                            {selectedRequestForEdit.isPaid
                                                ? 'Tariffa contrattuale applicata (costo a carico azienda).'
                                                : 'Non retribuita (costo calcolato a 0€).'}
                                        </p>
                                    </div>
                                    <Switch
                                        id="edit-req-is-paid"
                                        checked={selectedRequestForEdit.isPaid}
                                        onCheckedChange={(checked) => setSelectedRequestForEdit(prev => prev ? ({ ...prev, isPaid: checked }) : null)}
                                    />
                                </div>
                            )}

                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Stato di Approvazione</Label>
                                <Select 
                                    value={selectedRequestForEdit.status} 
                                    onValueChange={(val: any) => setSelectedRequestForEdit(prev => prev ? ({ ...prev, status: val }) : null)}
                                >
                                    <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="approvato">✅ Approvato</SelectItem>
                                        <SelectItem value="rifiutato">❌ Non Approvato / Rifiutato</SelectItem>
                                        <SelectItem value="in_attesa">⏳ In attesa</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Note / Motivazione</Label>
                                <Textarea 
                                    value={selectedRequestForEdit.reason} 
                                    onChange={(e) => setSelectedRequestForEdit(prev => prev ? ({ ...prev, reason: e.target.value }) : null)}
                                    placeholder="Es. Recupero ore da straordinari svolti..."
                                    rows={2}
                                    className="text-xs resize-none"
                                />
                            </div>
                        </div>
                    )}

                    <ResponsiveDialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-between items-center gap-2 pt-2 border-t">
                        <div>
                            {selectedRequestForEdit?.id && (
                                <Button 
                                    type="button" 
                                    variant="ghost" 
                                    size="sm" 
                                    onClick={() => {
                                        if (selectedRequestForEdit?.id) {
                                            handleDeleteRequest(selectedRequestForEdit.id);
                                            setIsAbsenceDialogOpen(false);
                                        }
                                    }}
                                    className="text-destructive hover:bg-destructive/10 text-xs"
                                >
                                    <Trash2 className="h-3.5 w-3.5 mr-1" /> Elimina
                                </Button>
                            )}
                        </div>
                        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                            <Button type="button" variant="outline" size="sm" onClick={() => setIsAbsenceDialogOpen(false)}>
                                Annulla
                            </Button>
                            <Button 
                                type="button" 
                                size="sm" 
                                onClick={handleSaveAbsenceEdit} 
                                disabled={isSavingAbsence}
                                className="bg-blue-600 hover:bg-blue-700 text-white font-bold"
                            >
                                {isSavingAbsence ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />}
                                Salva Modifiche
                            </Button>
                        </div>
                    </ResponsiveDialogFooter>
                </ResponsiveDialogContent>
            </ResponsiveDialog>

            <ResponsiveDialog open={isAddRequestOpen} onOpenChange={setIsAddRequestOpen}>
                <ResponsiveDialogContent className="sm:max-w-xl">
                    <ResponsiveDialogHeader>
                        <ResponsiveDialogTitle>Aggiungi Richiesta per {operator.firstName} {operator.lastName}</ResponsiveDialogTitle>
                        <ResponsiveDialogDescription>
                            Inserisci direttamente una richiesta di Ferie, Malattia, Permesso o Assenza per questo operatore.
                        </ResponsiveDialogDescription>
                    </ResponsiveDialogHeader>
                    <div className="py-2">
                        <RequestForm 
                            userId={operator.id} 
                            onFinished={() => {
                                setIsAddRequestOpen(false);
                            }} 
                            role="admin" 
                        />
                    </div>
                </ResponsiveDialogContent>
            </ResponsiveDialog>

            <ResponsiveDialog open={isAddShiftOpen} onOpenChange={setIsAddShiftOpen}>
                <ResponsiveDialogContent>
                    <ResponsiveDialogHeader>
                        <ResponsiveDialogTitle>Aggiungi Turno Manuale</ResponsiveDialogTitle>
                        <ResponsiveDialogDescription>Seleziona il giorno e inserisci gli orari del turno. Il sistema capirà se è ordinario o straordinario.</ResponsiveDialogDescription>
                    </ResponsiveDialogHeader>
                     <div className="grid gap-4 py-4">
                        <div className="flex items-center space-x-2">
                            <Checkbox id="multi-select" checked={isMultiSelect} onCheckedChange={(checked) => setIsMultiSelect(!!checked)} />
                            <Label htmlFor="multi-select" className="text-sm font-semibold">Selezione Multipla</Label>
                        </div>
                        <div className="space-y-2">
                           <Label>{isMultiSelect ? 'Seleziona i giorni' : 'Giorno del turno'}</Label>
                           {isMultiSelect ? (
                                    <Calendar
                                        mode="multiple"
                                        selected={multipleShiftDates}
                                        onSelect={(dates: any) => setMultipleShiftDates(dates || [])}
                                        className="rounded-md border mx-auto"
                                        disabled={(date) => date > new Date() || date < subDays(new Date(), 90)}
                                        locale={it}
                                    />
                                ) : (
                                    <Calendar
                                        mode="single"
                                        selected={newShiftDate}
                                        onSelect={(date: any) => setNewShiftDate(date)}
                                        className="rounded-md border mx-auto"
                                        disabled={(date) => date > new Date() || date < subDays(new Date(), 90)}
                                        locale={it}
                                    />
                                )}
                           {!isMultiSelect && newShiftDate && (
                                <p className="text-sm text-muted-foreground pt-2">
                                    {contractualStartTime 
                                        ? `Inizio turno previsto: ${contractualStartTime}`
                                        : "Nessun orario di inizio specifico previsto per questo giorno."
                                    }
                                </p>
                           )}
                           {isMultiSelect && multipleShiftDates.length > 0 && (
                               <p className="text-sm text-primary font-medium pt-2">
                                   {multipleShiftDates.length} giorni selezionati
                               </p>
                           )}
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="manual-entrata">Entrata</Label>
                                <Input id="manual-entrata" type="time" value={newShiftTimes.entrata} onChange={e => setNewShiftTimes(p => ({...p, entrata: e.target.value}))} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="manual-uscita">Uscita</Label>
                                <Input id="manual-uscita" type="time" value={newShiftTimes.uscita} onChange={e => setNewShiftTimes(p => ({...p, uscita: e.target.value}))} />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="manual-pausa">Inizio Pausa (Opz.)</Label>
                                <Input id="manual-pausa" type="time" value={newShiftTimes.pausa} onChange={e => setNewShiftTimes(p => ({...p, pausa: e.target.value}))} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="manual-fine-pausa">Fine Pausa (Opz.)</Label>
                                <Input id="manual-fine-pausa" type="time" value={newShiftTimes.fine_pausa} onChange={e => setNewShiftTimes(p => ({...p, fine_pausa: e.target.value}))} />
                            </div>
                        </div>
                        <Separator/>
                         <div className="flex items-center space-x-2">
                            <Checkbox id="add-ignore-contractual" checked={newShiftIgnoreContractual} onCheckedChange={(checked) => setNewShiftIgnoreContractual(!!checked)} />
                            <Label htmlFor="add-ignore-contractual" className="text-sm font-normal">
                                Ignora orario di inizio contrattuale
                            </Label>
                        </div>
                         <div className="flex items-center space-x-2">
                            <Checkbox id="add-is-makeup" checked={newShiftIsMakeup} onCheckedChange={(checked) => setNewShiftIsMakeup(!!checked)} />
                            <Label htmlFor="add-is-makeup" className="text-sm font-normal">
                                Questo turno è un recupero
                            </Label>
                        </div>
                        {newShiftIsMakeup && (
                            <div className="space-y-2">
                                <Label>Recupero di:</Label>
                                 <Input type="date" value={newShiftMakeupDay} onChange={e => setNewShiftMakeupDay(e.target.value)} />
                            </div>
                        )}
                    </div>
                    <ResponsiveDialogFooter>
                        <Button variant="outline" onClick={() => setIsAddShiftOpen(false)}>Annulla</Button>
                        <Button onClick={handleAddManualShift}>Salva Turno</Button>
                    </ResponsiveDialogFooter>
                </ResponsiveDialogContent>
            </ResponsiveDialog>
            
            <AlertDialog open={isConfirmingDelete} onOpenChange={setIsConfirmingDelete}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Sei sicuro?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Questa azione eliminerà le timbrature per questo turno in modo permanente. L'azione non può essere annullata.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Annulla</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteShift}>
                            Elimina
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog open={!!eventToDelete} onOpenChange={(open) => !open && setEventToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Eliminare questo evento orfano?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Questa azione è permanente e non può essere annullata.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel onClick={() => setEventToDelete(null)}>Annulla</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteOrphanedEvent}>Elimina Evento</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>


            <AlertDialog open={isConfirmingOvertimeDelete} onOpenChange={setIsConfirmingOvertimeDelete}>
                <AlertDialogContent>
                    <AlertDialogHeader><AlertDialogTitle>Sei sicuro?</AlertDialogTitle><AlertDialogDescription>Questa azione eliminerà questo turno straordinario in modo permanente. L'azione non può essere annullata.</AlertDialogDescription></AlertDialogHeader>
                    <AlertDialogFooter><AlertDialogCancel onClick={() => setOvertimeShiftToDelete(null)}>Annulla</AlertDialogCancel><AlertDialogAction onClick={handleDeleteOvertimeShift}>Elimina Turno</AlertDialogAction></AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            
             <ResponsiveDialog open={isDetailOpen} onOpenChange={(open) => { setIsDetailOpen(open); if (!open) setInlineManualRef(null); }}>
                <ResponsiveDialogContent className="sm:max-w-3xl">
                    <ResponsiveDialogHeader className="pb-2">
                        <div className="flex justify-between items-start">
                            <div>
                                 <ResponsiveDialogTitle>Dettaglio Turno per {operator.firstName}</ResponsiveDialogTitle>
                                {detailShift?.events[0]?.timestamp && <ResponsiveDialogDescription>Turno del {formatDate(detailShift.events[0].timestamp)} {detailShift.makeupOfDay && `(Recupero del ${format(parse(detailShift.makeupOfDay, 'yyyy-MM-dd', new Date()), 'PPP', { locale: it })})`}</ResponsiveDialogDescription>}
                            </div>
                             <div className="flex items-center gap-2">
                                {detailShift?.isOnLeaveDay && (
                                    <div className='flex items-center gap-2 text-yellow-600 bg-yellow-500/10 p-2 rounded-md'>
                                        <AlertCircle className="h-5 w-5" />
                                        <span className="text-sm font-medium">Timbrato in giorno di assenza</span>
                                    </div>
                                )}
                                {detailShift && (
                                    <Button variant="ghost" size="icon" onClick={() => {
                                        const note = dailyNotes.find(n => isSameDay(parse(n.date, 'yyyy-MM-dd', new Date()), detailShift.date));
                                        setEditingNote({ date: detailShift.date, currentNote: note?.note || '' });
                                        setNoteContent(note?.note || '');
                                    }}>
                                        <FileText className={cn('h-5 w-5', dailyNotes.some(n => isSameDay(parse(n.date, 'yyyy-MM-dd', new Date()), detailShift.date)) ? 'text-green-500' : 'text-foreground')}/>
                                    </Button>
                                )}
                             </div>
                        </div>
                    </ResponsiveDialogHeader>

                     {detailShift && operator && (() => {
                        const clockInEvent = detailShift.events.find(e => e.type === 'entrata');
                        const dayToUseDate = clockInEvent?.makeupOfDay ? parse(clockInEvent.makeupOfDay, 'yyyy-MM-dd', new Date()) : detailShift.date;
                        const dayToUse = dayIndexToName[getDayFns(dayToUseDate)];
                        const schedule = operator.workSchedule[dayToUse];
                        
                        const { ordinary, overtime, leave, worked, calculationStart, calculationEnd } = calculateHours(detailShift, schedule, detailShift.ignoreContractualStart, operator);

                        const associatedLeaveRequest = detailShift.status === 'confermato' 
                            ? approvedRequests.find(r => r.associatedShiftId === detailShift.id && r.type === 'permesso')
                            : null;
                        
                        const finalOvertime = overtime;
                        
                        let mainResultLabel = 'Straordinari';
                        let mainResultValue = `${finalOvertime}h`;

                        const permissionHours = associatedLeaveRequest?.hours ?? leave;

                        if (finalOvertime === 0 && permissionHours > 0) {
                            mainResultLabel = 'Permessi';
                            mainResultValue = `${permissionHours}h`;
                        } else if (finalOvertime > 0 && permissionHours > 0) {
                             mainResultValue = `${finalOvertime}h (Perm: ${permissionHours}h)`;
                        }

                        return (
                             <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-center my-2">
                                <div className="space-y-1 rounded-md border p-1.5">
                                    <p className="text-xs font-medium text-muted-foreground">Ore Previste</p>
                                    <p className="text-lg font-bold">{getContractualHoursForShift(detailShift)}h</p>
                                </div>
                                <div className="space-y-1 rounded-md border p-1.5">
                                    <p className="text-xs font-medium text-muted-foreground">Ore Ordinarie</p>
                                    <p className="text-lg font-bold">{isNaN(ordinary) ? '0h' : `${ordinary}h`}</p>
                                </div>
                                <div className="space-y-1 rounded-md border p-1.5">
                                     <p className="text-xs font-medium text-muted-foreground">{mainResultLabel}</p>
                                    <p className="text-lg font-bold">{isNaN(overtime) ? '0h' : mainResultValue}</p>
                                </div>
                                <div className="space-y-1 rounded-md border p-1.5">
                                    <p className="text-xs font-medium text-muted-foreground">Ore Effettive</p>
                                    <p className="text-lg font-bold">{formatMinutes(worked)}</p>
                                </div>
                            </div>
                        );
                    })()}


                    {detailShift && (() => {
                        const validationErr = (detailShift.status !== 'confermato' && detailShift.status !== 'rifiutato')
                            ? validateShiftBeforeApproval(detailShift)
                            : null;
                        if (!validationErr) return null;
                        return (
                            <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg p-3 my-2 flex items-start gap-2.5">
                                <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                                <div className="text-xs sm:text-sm text-red-800 dark:text-red-200">
                                    <p className="font-bold">Approvazione bloccata: orario da correggere</p>
                                    <p className="mt-0.5">{validationErr}</p>
                                </div>
                            </div>
                        );
                    })()}

                    <div className="overflow-x-auto mt-2 max-h-80 overflow-y-auto">
                        {detailShift && (() => {
                            const entryEv = detailShift.events.find(e => e.type === 'entrata');
                            const exitEv = detailShift.events.find(e => e.type === 'uscita');
                            const hasManual = Boolean(entryEv?.manualReferenceStart || entryEv?.manualReferenceEnd || exitEv?.manualReferenceEnd);
                            const isEditingThis = inlineManualRef && !inlineManualRef.isOvertime && inlineManualRef.shiftId === detailShift.id;

                            return (
                                <div className="mb-2.5 rounded-lg border bg-indigo-50/50 dark:bg-indigo-950/20 border-indigo-200 dark:border-indigo-800/60 p-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 text-xs">
                                            <Clock className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                            <span className="font-semibold text-indigo-900 dark:text-indigo-200">
                                                Orari di riferimento tra parentesi:
                                            </span>
                                            {hasManual ? (
                                                <Badge variant="outline" className="text-[10px] bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-900/50 dark:text-indigo-200 font-bold">
                                                    Manuale ({entryEv?.manualReferenceStart || 'auto'} → {entryEv?.manualReferenceEnd || exitEv?.manualReferenceEnd || 'auto'})
                                                </Badge>
                                            ) : (
                                                <span className="text-muted-foreground">Automatico (regola :00 / :30)</span>
                                            )}
                                        </div>
                                        {!isEditingThis && entryEv && exitEv && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="h-7 px-2.5 text-xs border-indigo-300 text-indigo-700 hover:bg-indigo-100 dark:text-indigo-300 dark:hover:bg-indigo-900/40"
                                                onClick={() => setInlineManualRef({
                                                    shiftId: detailShift.id,
                                                    isOvertime: false,
                                                    start: entryEv.manualReferenceStart || format(entryEv.timestamp.toDate(), 'HH:mm'),
                                                    end: entryEv.manualReferenceEnd || exitEv.manualReferenceEnd || format(exitEv.timestamp.toDate(), 'HH:mm'),
                                                })}
                                            >
                                                <Pencil className="h-3 w-3 mr-1" />
                                                {hasManual ? 'Modifica Riferimenti' : 'Gestisci Manualmente'}
                                            </Button>
                                        )}
                                    </div>
                                    {isEditingThis && (
                                        <div className="mt-2.5 pt-2.5 border-t border-indigo-200/70 dark:border-indigo-800/50 space-y-2.5">
                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="space-y-1">
                                                    <Label htmlFor="inline-ref-start" className="text-[11px] font-semibold">Riferimento Inizio (es. 14:16)</Label>
                                                    <Input
                                                        id="inline-ref-start"
                                                        type="time"
                                                        step="60"
                                                        className="h-8 text-sm bg-background font-mono"
                                                        value={inlineManualRef.start}
                                                        onChange={(e) => setInlineManualRef(prev => prev ? { ...prev, start: e.target.value } : null)}
                                                    />
                                                </div>
                                                <div className="space-y-1">
                                                    <Label htmlFor="inline-ref-end" className="text-[11px] font-semibold">Riferimento Uscita (es. 16:16)</Label>
                                                    <Input
                                                        id="inline-ref-end"
                                                        type="time"
                                                        step="60"
                                                        className="h-8 text-sm bg-background font-mono"
                                                        value={inlineManualRef.end}
                                                        onChange={(e) => setInlineManualRef(prev => prev ? { ...prev, end: e.target.value } : null)}
                                                    />
                                                </div>
                                            </div>
                                            <p className="text-[11px] text-muted-foreground">
                                                Gli orari inseriti qui vengono usati esattamente al minuto per il calcolo delle ore, senza applicare arrotondamenti ai :00 o :30.
                                            </p>
                                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                                                {hasManual && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        className="h-7 text-xs text-amber-700 hover:text-amber-800"
                                                        disabled={isSavingInlineManualRef}
                                                        onClick={() => handleSaveInlineManualRef(true)}
                                                    >
                                                        Ripristina Automatico
                                                    </Button>
                                                )}
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    className="h-7 text-xs"
                                                    disabled={isSavingInlineManualRef}
                                                    onClick={() => setInlineManualRef(null)}
                                                >
                                                    Annulla
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className="h-7 text-xs bg-indigo-600 hover:bg-indigo-700 text-white"
                                                    disabled={isSavingInlineManualRef}
                                                    onClick={() => handleSaveInlineManualRef(false)}
                                                >
                                                    {isSavingInlineManualRef && <Loader2 className="h-3 w-3 animate-spin mr-1" />}
                                                    Applica e Ricalcola
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })()}
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="whitespace-nowrap">Orario</TableHead>
                                    <TableHead className="whitespace-nowrap">Evento</TableHead>
                                    <TableHead className="whitespace-nowrap">Stato</TableHead>
                                    <TableHead className="whitespace-nowrap">Posizione</TableHead>
                                    <TableHead className="text-right whitespace-nowrap w-[120px]">Azioni</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {(() => {
                                    if (!detailShift) return null;
                                    
                                    const displayEvents = [...detailShift.events].sort((a, b) => a.timestamp.toMillis() - b.timestamp.toMillis());
                                    const entryEvent = displayEvents.find(ev => ev.type === 'entrata');
                                    const exitEvent = displayEvents.find(ev => ev.type === 'uscita');
                                    const dayToUseDate = entryEvent?.makeupOfDay ? parse(entryEvent.makeupOfDay, 'yyyy-MM-dd', new Date()) : detailShift.date;
                                    const { calculationStart, calculationEnd } = calculateHours(detailShift, getScheduleForDate(operator, dayToUseDate), detailShift.ignoreContractualStart, operator);
                                    const hasManualStart = Boolean(entryEvent?.manualReferenceStart);
                                    const hasManualEnd = Boolean(entryEvent?.manualReferenceEnd || exitEvent?.manualReferenceEnd);

                                    return displayEvents.map(t => {
                                        const originalTime = format(t.timestamp.toDate(), 'HH:mm:ss');
                                        let referenceTime = '';
                                        let isManualRef = false;

                                        if (t.type === 'entrata' && calculationStart) {
                                            referenceTime = `(${format(calculationStart, 'HH:mm')})`;
                                            isManualRef = hasManualStart;
                                        } else if (t.type === 'uscita' && calculationEnd) {
                                            referenceTime = `(${format(calculationEnd, 'HH:mm')})`;
                                            isManualRef = hasManualEnd;
                                        }
                                        
                                        return (
                                        <TableRow key={t.id}>
                                            <TableCell className={cn("whitespace-nowrap", t.isAuto && "text-muted-foreground italic")}>
                                               <div className='flex flex-col'>
                                                  <span className="flex items-center gap-1.5 font-mono">
                                                     {t.status === 'sospesa' && t.suggestedTime && !t.originalTime ? '--:--:--' : originalTime}{' '}
                                                     {referenceTime && (
                                                         <span className={cn(isManualRef && "text-indigo-600 dark:text-indigo-400 font-bold")}>
                                                             {referenceTime}
                                                         </span>
                                                     )}
                                                     {isManualRef && (
                                                         <Badge variant="outline" className="text-[9px] h-4 px-1 py-0 border-indigo-400 text-indigo-700 bg-indigo-50 dark:bg-indigo-950/30 dark:text-indigo-300 font-sans">
                                                             Manuale
                                                         </Badge>
                                                     )}
                                                  </span>
                                                  {(t.status === 'sospesa' && t.suggestedTime) ? (
                                                      t.originalTime ? (
                                                          <Badge variant="outline" className="text-[10px] h-auto px-1.5 py-0.5 border-orange-400 text-orange-600 bg-orange-50 dark:bg-orange-950/20 font-semibold block mt-1 w-fit">
                                                              Rettifica richiesta da {t.originalTime} a {t.suggestedTime}
                                                          </Badge>
                                                      ) : (
                                                          <Badge variant="outline" className="text-[10px] h-auto px-1.5 py-0.5 border-blue-400 text-blue-600 bg-blue-50 dark:bg-blue-950/20 font-semibold block mt-1 w-fit">
                                                              Richiesta inserimento: {t.suggestedTime}
                                                          </Badge>
                                                      )
                                                  ) : (t.type === 'entrata' || t.type === 'uscita') && (t.isRectified || t.rectificationStatus === 'approvata' || t.originalTime) ? (
                                                       <Badge variant="outline" className="text-[10px] h-auto px-1.5 py-0.5 border-purple-400 text-purple-700 bg-purple-50 dark:bg-purple-950/20 font-semibold block mt-1 w-fit">
                                                           Rettificata{t.originalTime ? ` (era ${t.originalTime})` : ''}
                                                       </Badge>
                                                  ) : null}
                                               </div>
                                            </TableCell>
                                            <TableCell className={cn("capitalize whitespace-nowrap", t.isAuto && "text-muted-foreground italic")}>{t.type.replace('_', ' ')}</TableCell>
                                            <TableCell className="whitespace-nowrap">
                                                <Badge variant={t.status === 'confermata' ? 'secondary' : t.status === 'rifiutata' ? 'destructive' : 'default'} className={cn(t.status === 'sospesa' && "bg-yellow-500 text-white")}>
                                                    {t.status}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap">
                                               {t.latitude && t.longitude ? (
                                                    <a href={`https://www.google.com/maps?q=${t.latitude},${t.longitude}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-primary hover:underline">
                                                        <MapPin className="h-4 w-4"/> Mappa
                                                    </a>
                                                ) : (
                                                    <span>Manuale</span>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-right whitespace-nowrap flex items-center justify-end gap-1.5 h-full">
                                                {(t.status === 'sospesa' && t.suggestedTime) && (
                                                    <>
                                                        <Button 
                                                            variant="outline" 
                                                            size="sm" 
                                                            className="h-7 px-2 border-green-500 hover:bg-green-500 hover:text-white text-green-600 flex items-center gap-1 font-bold text-[10px] uppercase tracking-wider"
                                                            onClick={() => handleApproveRectification(t, detailShift)}
                                                        >
                                                            <CheckCircle className="h-3.5 w-3.5" /> Applica
                                                        </Button>
                                                        <Button 
                                                            variant="outline" 
                                                            size="sm" 
                                                            className="h-7 px-2 border-red-500 hover:bg-red-500 hover:text-white text-red-600 flex items-center gap-1 font-bold text-[10px] uppercase tracking-wider"
                                                            onClick={() => handleRejectRectification(t, detailShift)}
                                                        >
                                                            <XCircle className="h-3.5 w-3.5" /> Rifiuta
                                                        </Button>
                                                    </>
                                                )}
                                                <Button variant="ghost" size="icon" onClick={() => { setDeletingTimbratura(t); setIsDeleteTimbraturaDialogOpen(true); }}>
                                                    <Trash2 className="h-4 w-4 text-destructive" />
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    )});
                                })()}
                            </TableBody>
                        </Table>
                    </div>

                      <ResponsiveDialogFooter className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-4">
                        {(detailShift?.status === 'in_sospeso' || detailShift?.status === 'in_corso' || detailShift?.events.some(e => e.rectificationStatus === 'approvata' || e.status === 'sospesa')) ? (
                             <>
                               <Button variant="destructive" className="w-full sm:col-span-1" onClick={() => handleRejectShift(detailShift)}>
                                  <XCircle className="mr-2 h-4 w-4"/> Rifiuta
                               </Button>
                                <Button variant="outline" className="w-full sm:col-span-1" onClick={() => handleOpenEditDialog(detailShift!)}>
                                    <Pencil className="mr-2 h-4 w-4" /> Modifica
                                </Button>
                               <Button className="w-full sm:col-span-1" onClick={() => handleApprovalProcess(detailShift)}>
                                  <CheckCircle className="mr-2 h-4 w-4"/> Approva Turno
                               </Button>
                             </>
                        ) : (
                             <>
                                <Button variant="destructive" className="w-full sm:col-span-1" onClick={() => { setShiftToDelete(detailShift); setIsConfirmingDelete(true); }}>
                                    <Trash2 className="mr-2 h-4 w-4" /> Elimina
                                </Button>
                                <Button className="w-full sm:col-span-1" variant="outline" onClick={() => handleOpenEditDialog(detailShift!)}>
                                    <Pencil className="mr-2 h-4 w-4" /> Modifica
                                </Button>
                                <ResponsiveDialogClose asChild>
                                    <Button className="w-full sm:col-span-1" variant="outline">Chiudi</Button>
                                </ResponsiveDialogClose>
                             </>
                        )}
                    </ResponsiveDialogFooter>
                </ResponsiveDialogContent>
            </ResponsiveDialog>
            
            <ResponsiveDialog open={isDetailOvertimeOpen} onOpenChange={(open) => { setIsDetailOvertimeOpen(open); if (!open) setInlineManualRef(null); }}>
                <ResponsiveDialogContent className="sm:max-w-3xl">
                    <ResponsiveDialogHeader>
                        <ResponsiveDialogTitle>Dettaglio Turno Straordinario per {operator.firstName}</ResponsiveDialogTitle>
                        {detailOvertimeShift?.date && <ResponsiveDialogDescription>Turno del {formatDate(detailOvertimeShift.date)}</ResponsiveDialogDescription>}
                    </ResponsiveDialogHeader>
                    {detailOvertimeShift && (
                        <div className="grid grid-cols-2 gap-4 text-center my-4">
                            <div>
                                <p className="text-sm font-medium text-muted-foreground">Ore Totali Lavorate</p>
                                <p className="text-2xl font-bold">{formatMinutes(calculateOvertimeShiftMinutes(detailOvertimeShift))}</p>
                            </div>
                            <div>
                                <p className="text-sm font-medium text-muted-foreground">Straordinario Calcolato</p>
                                <p className="text-2xl font-bold">{calculateOvertimeShiftHours(detailOvertimeShift)}h</p>
                            </div>
                        </div>
                    )}
                    <div className="overflow-x-auto mt-2 max-h-80 overflow-y-auto">
                        {detailOvertimeShift && (() => {
                            const entryEv = detailOvertimeShift.events.find(e => e.type === 'entrata');
                            const exitEv = detailOvertimeShift.events.find(e => e.type === 'uscita');
                            const hasManual = Boolean(detailOvertimeShift.manualReferenceStart || detailOvertimeShift.manualReferenceEnd);
                            const isEditingThis = inlineManualRef && inlineManualRef.isOvertime && inlineManualRef.shiftId === detailOvertimeShift.id;

                            return (
                                <div className="mb-2.5 rounded-lg border bg-indigo-50/50 dark:bg-indigo-950/20 border-indigo-200 dark:border-indigo-800/60 p-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 text-xs">
                                            <Clock className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                            <span className="font-semibold text-indigo-900 dark:text-indigo-200">
                                                Orari di riferimento tra parentesi:
                                            </span>
                                            {hasManual ? (
                                                <Badge variant="outline" className="text-[10px] bg-indigo-100 text-indigo-800 border-indigo-300 font-bold">
                                                    Manuale ({detailOvertimeShift.manualReferenceStart || 'auto'} → {detailOvertimeShift.manualReferenceEnd || 'auto'})
                                                </Badge>
                                            ) : (
                                                <span className="text-muted-foreground">Automatico (regola :00 / :30)</span>
                                            )}
                                        </div>
                                        {!isEditingThis && entryEv && exitEv && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="h-7 px-2.5 text-xs border-indigo-300 text-indigo-700 hover:bg-indigo-100"
                                                onClick={() => setInlineManualRef({
                                                    shiftId: detailOvertimeShift.id,
                                                    isOvertime: true,
                                                    start: detailOvertimeShift.manualReferenceStart || format(entryEv.timestamp.toDate(), 'HH:mm'),
                                                    end: detailOvertimeShift.manualReferenceEnd || format(exitEv.timestamp.toDate(), 'HH:mm'),
                                                })}
                                            >
                                                <Pencil className="h-3 w-3 mr-1" />
                                                {hasManual ? 'Modifica Riferimenti' : 'Gestisci Manualmente'}
                                            </Button>
                                        )}
                                    </div>
                                    {isEditingThis && (
                                        <div className="mt-2.5 pt-2.5 border-t border-indigo-200/70 space-y-2.5">
                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="space-y-1">
                                                    <Label htmlFor="inline-ot-ref-start" className="text-[11px] font-semibold">Riferimento Inizio</Label>
                                                    <Input
                                                        id="inline-ot-ref-start"
                                                        type="time"
                                                        step="60"
                                                        className="h-8 text-sm bg-background font-mono"
                                                        value={inlineManualRef.start}
                                                        onChange={(e) => setInlineManualRef(prev => prev ? { ...prev, start: e.target.value } : null)}
                                                    />
                                                </div>
                                                <div className="space-y-1">
                                                    <Label htmlFor="inline-ot-ref-end" className="text-[11px] font-semibold">Riferimento Uscita</Label>
                                                    <Input
                                                        id="inline-ot-ref-end"
                                                        type="time"
                                                        step="60"
                                                        className="h-8 text-sm bg-background font-mono"
                                                        value={inlineManualRef.end}
                                                        onChange={(e) => setInlineManualRef(prev => prev ? { ...prev, end: e.target.value } : null)}
                                                    />
                                                </div>
                                            </div>
                                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                                                {hasManual && (
                                                    <Button type="button" variant="ghost" size="sm" className="h-7 text-xs text-amber-700" disabled={isSavingInlineManualRef} onClick={() => handleSaveInlineManualRef(true)}>
                                                        Ripristina Automatico
                                                    </Button>
                                                )}
                                                <Button type="button" variant="outline" size="sm" className="h-7 text-xs" disabled={isSavingInlineManualRef} onClick={() => setInlineManualRef(null)}>
                                                    Annulla
                                                </Button>
                                                <Button type="button" size="sm" className="h-7 text-xs bg-indigo-600 hover:bg-indigo-700 text-white" disabled={isSavingInlineManualRef} onClick={() => handleSaveInlineManualRef(false)}>
                                                    {isSavingInlineManualRef && <Loader2 className="h-3 w-3 animate-spin mr-1" />}
                                                    Applica e Ricalcola
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })()}
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Orario</TableHead>
                                    <TableHead>Evento</TableHead>
                                    <TableHead>Posizione</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {detailOvertimeShift && operator && (() => {
                                    const { calculationStart, calculationEnd } = calculateShiftDetails(getOvertimeEventsWithManualRef(detailOvertimeShift), getScheduleForDate(operator, detailOvertimeShift.date.toDate()), false, operator);

                                    return detailOvertimeShift.events.map((e, i) => {
                                        const originalTime = format(e.timestamp.toDate(), 'HH:mm:ss');
                                        let referenceTime = '';
                                        let isManualRef = false;

                                        if (e.type === 'entrata' && calculationStart) {
                                            referenceTime = `(${format(calculationStart, 'HH:mm')})`;
                                            isManualRef = Boolean(detailOvertimeShift.manualReferenceStart);
                                        } else if (e.type === 'uscita' && calculationEnd) {
                                            referenceTime = `(${format(calculationEnd, 'HH:mm')})`;
                                            isManualRef = Boolean(detailOvertimeShift.manualReferenceEnd);
                                        }

                                        return (
                                            <TableRow key={i}>
                                                <TableCell>
                                                    <span className='italic font-mono'>
                                                        {originalTime}{' '}
                                                        {referenceTime && (
                                                            <span className={cn(isManualRef && "text-indigo-600 dark:text-indigo-400 font-bold not-italic")}>
                                                                {referenceTime}
                                                            </span>
                                                        )}
                                                    </span>
                                                </TableCell>
                                                <TableCell className="capitalize">{e.type.replace('_', ' ')}</TableCell>
                                                <TableCell className="whitespace-nowrap">
                                                {e.latitude && e.longitude ? (
                                                        <a href={`https://www.google.com/maps?q=${e.latitude},${e.longitude}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-primary hover:underline">
                                                            <MapPin className="h-4 w-4"/> Mappa
                                                        </a>
                                                    ) : (
                                                        <span>N/D</span>
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        )
                                    });
                                })()}
                            </TableBody>
                        </Table>
                    </div>
                     <ResponsiveDialogFooter className="grid grid-cols-2 gap-2 mt-4 sm:flex">
                        <Button className="w-full" variant="outline" onClick={() => setIsDetailOvertimeOpen(false)}>Chiudi</Button>
                         {detailOvertimeShift && detailOvertimeShift.status === 'in_attesa_di_approvazione' && (
                            <>
                               <Button variant="destructive" className="w-full" onClick={() => handleOvertimeShiftAction(detailOvertimeShift, 'reject')}>
                                  <XCircle className="mr-2 h-4 w-4"/> Rifiuta
                               </Button>
                               <Button className="w-full" onClick={() => handleOvertimeShiftApprovalProcess(detailOvertimeShift)}>
                                  <CheckCircle className="mr-2 h-4 w-4"/> Approva
                               </Button>
                            </>
                         )}
                         {detailOvertimeShift && (
                            <>
                                <Button variant="destructive" className="w-full" onClick={() => { setOvertimeShiftToDelete(detailOvertimeShift); setIsConfirmingOvertimeDelete(true); }}><Trash2 className="mr-2 h-4 w-4"/> Elimina</Button>
                                <Button variant="outline" className="w-full" onClick={() => handleOpenEditOvertimeDialog(detailOvertimeShift)}><Pencil className="mr-2 h-4 w-4"/> Modifica</Button>
                            </>
                         )}
                    </ResponsiveDialogFooter>
                </ResponsiveDialogContent>
            </ResponsiveDialog>

            <ResponsiveDialog open={isEditShiftOpen || isEditOvertimeOpen} onOpenChange={isEditShiftOpen ? setIsEditShiftOpen : setIsEditOvertimeOpen}>
                <ResponsiveDialogContent>
                    <ResponsiveDialogHeader><ResponsiveDialogTitle>Modifica Turno</ResponsiveDialogTitle></ResponsiveDialogHeader>
                    <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="edit-entrata">Entrata*</Label>
                                <Input id="edit-entrata" type="time" value={editShiftTimes.entrata} onChange={e => setEditShiftTimes(p => ({...p, entrata: e.target.value}))} required />
                                {isEditShiftOpen && editingShift?.events.find(e => e.type === 'entrata')?.suggestedTime && (
                                    <div className="flex items-center gap-2 mt-1">
                                        <span className="text-[10px] text-blue-600 font-semibold italic">Suggerito: {editingShift.events.find(e => e.type === 'entrata')?.suggestedTime}</span>
                                        <Button 
                                            variant="ghost" 
                                            size="sm" 
                                            className="h-5 px-1 text-[10px] text-blue-600 hover:text-blue-700"
                                            onClick={() => setEditShiftTimes(p => ({...p, entrata: editingShift.events.find(e => e.type === 'entrata')!.suggestedTime!}))}
                                        >
                                            Usa
                                        </Button>
                                    </div>
                                )}
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="edit-uscita">Uscita</Label>
                                <Input id="edit-uscita" type="time" value={editShiftTimes.uscita} onChange={e => setEditShiftTimes(p => ({...p, uscita: e.target.value}))} />
                                {isEditShiftOpen && editingShift?.events.find(e => e.type === 'uscita')?.suggestedTime && (
                                    <div className="flex items-center gap-2 mt-1">
                                        <span className="text-[10px] text-blue-600 font-semibold italic">Suggerito: {editingShift.events.find(e => e.type === 'uscita')?.suggestedTime}</span>
                                        <Button 
                                            variant="ghost" 
                                            size="sm" 
                                            className="h-5 px-1 text-[10px] text-blue-600 hover:text-blue-700"
                                            onClick={() => setEditShiftTimes(p => ({...p, uscita: editingShift.events.find(e => e.type === 'uscita')!.suggestedTime!}))}
                                        >
                                            Usa
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="edit-pausa">Inizio Pausa (Opz.)</Label>
                                <Input id="edit-pausa" type="time" value={editShiftTimes.pausa} onChange={e => setEditShiftTimes(p => ({...p, pausa: e.target.value}))} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="edit-fine-pausa">Fine Pausa (Opz.)</Label>
                                <Input id="edit-fine-pausa" type="time" value={editShiftTimes.fine_pausa} onChange={e => setEditShiftTimes(p => ({...p, fine_pausa: e.target.value}))} />
                            </div>
                        </div>
                        {isEditShiftOpen && (
                            <>
                                <div className="flex items-center space-x-2">
                                    <Checkbox id="edit-ignore-contractual" checked={editIgnoreContractual} onCheckedChange={(checked) => setEditIgnoreContractual(!!checked)} />
                                    <Label htmlFor="edit-ignore-contractual" className="text-sm font-normal">
                                        Ignora orario di inizio contrattuale
                                    </Label>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="edit-makeup-day">Recupero del Giorno (Opzionale)</Label>
                                    <Input id="edit-makeup-day" type="date" value={editMakeupDay} onChange={e => setEditMakeupDay(e.target.value)} />
                                    <p className="text-xs text-muted-foreground">Lascia vuoto se non è un recupero.</p>
                                </div>
                            </>
                        )}
                        <div className="rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-3 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <div>
                                    <Label htmlFor="edit-manual-ref-switch" className="text-sm font-semibold text-indigo-900 dark:text-indigo-200 cursor-pointer">
                                        Orari di Riferimento Manuali (tra parentesi)
                                    </Label>
                                    <p className="text-[11px] text-muted-foreground">
                                        Imposta entrata e uscita esatte al minuto senza la regola dei :00 / :30.
                                    </p>
                                </div>
                                <Switch
                                    id="edit-manual-ref-switch"
                                    checked={editUseManualReference}
                                    onCheckedChange={(checked) => {
                                        setEditUseManualReference(checked);
                                        if (checked) {
                                            if (!editManualReferenceStart && editShiftTimes.entrata) setEditManualReferenceStart(editShiftTimes.entrata);
                                            if (!editManualReferenceEnd && editShiftTimes.uscita) setEditManualReferenceEnd(editShiftTimes.uscita);
                                        }
                                    }}
                                />
                            </div>
                            {editUseManualReference && (
                                <div className="grid grid-cols-2 gap-3 pt-1">
                                    <div className="space-y-1">
                                        <Label htmlFor="edit-manual-ref-start" className="text-xs font-semibold">Riferimento Inizio (es. 14:16)</Label>
                                        <Input id="edit-manual-ref-start" type="time" step="60" value={editManualReferenceStart} onChange={e => setEditManualReferenceStart(e.target.value)} className="bg-background font-mono" />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="edit-manual-ref-end" className="text-xs font-semibold">Riferimento Uscita (es. 16:16)</Label>
                                        <Input id="edit-manual-ref-end" type="time" step="60" value={editManualReferenceEnd} onChange={e => setEditManualReferenceEnd(e.target.value)} className="bg-background font-mono" />
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                    <ResponsiveDialogFooter>
                        <Button variant="outline" onClick={() => { setIsEditShiftOpen(false); setIsEditOvertimeOpen(false); }}>Annulla</Button>
                        <Button onClick={isEditShiftOpen ? handleEditShift : handleEditOvertimeShift}>Salva Modifiche</Button>
                    </ResponsiveDialogFooter>
                </ResponsiveDialogContent>
            </ResponsiveDialog>

            <ResponsiveDialog open={isEditOrphanOpen} onOpenChange={setIsEditOrphanOpen}>
                <ResponsiveDialogContent className="sm:max-w-xl">
                    <ResponsiveDialogHeader>
                        <ResponsiveDialogTitle className="flex items-center gap-2 text-xl font-bold">
                            <AlertCircle className="h-5 w-5 text-amber-600" />
                            Modifica Timbrature Orfane
                        </ResponsiveDialogTitle>
                        <ResponsiveDialogDescription className="text-sm">
                            {orphanEditState && (
                                <span>
                                    Giorno: <strong className="text-foreground">{formatDate(orphanEditState.dayDate)}</strong>. Imposta o modifica gli orari di entrata e uscita per formare un turno valido.
                                </span>
                            )}
                        </ResponsiveDialogDescription>
                    </ResponsiveDialogHeader>

                    {orphanEditState && (() => {
                        const daySchedule = getScheduleForDate(operator, orphanEditState.dayDate);
                        const hasSchedule = !!(daySchedule?.startTime || daySchedule?.endTime);

                        return (
                            <div className="space-y-4 py-3">
                                {hasSchedule && (
                                    <div className="bg-amber-50 dark:bg-amber-950/40 p-3 rounded-lg border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                                        <div className="text-amber-800 dark:text-amber-200">
                                            <span className="font-semibold">Orario contrattuale previsto:</span>{' '}
                                            {daySchedule.startTime || '--:--'} – {daySchedule.endTime || '--:--'}
                                        </div>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="h-7 text-xs border-amber-300 text-amber-800 hover:bg-amber-100 self-start sm:self-auto"
                                            onClick={() => {
                                                setOrphanEditState(prev => prev ? ({
                                                    ...prev,
                                                    entrata: prev.entrata || daySchedule.startTime || '',
                                                    uscita: prev.uscita || daySchedule.endTime || '',
                                                }) : null);
                                            }}
                                        >
                                            Usa orario contrattuale
                                        </Button>
                                    </div>
                                )}

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1.5 p-3 rounded-lg border bg-emerald-500/5 border-emerald-500/20">
                                        <Label htmlFor="orphan-entrata" className="text-sm font-semibold flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                                            <span>Orario Entrata*</span>
                                            {!orphanEditState.entrata && <span className="text-[11px] text-destructive font-normal">Mancante</span>}
                                        </Label>
                                        <Input
                                            id="orphan-entrata"
                                            type="time"
                                            className="h-10 text-base font-bold bg-background"
                                            value={orphanEditState.entrata}
                                            onChange={(e) => setOrphanEditState(prev => prev ? ({ ...prev, entrata: e.target.value }) : null)}
                                            placeholder="HH:mm"
                                        />
                                        <p className="text-[11px] text-muted-foreground">Es. 08:30 (inizio del turno lavorativo)</p>
                                    </div>

                                    <div className="space-y-1.5 p-3 rounded-lg border bg-rose-500/5 border-rose-500/20">
                                        <Label htmlFor="orphan-uscita" className="text-sm font-semibold flex items-center justify-between text-rose-700 dark:text-rose-400">
                                            <span>Orario Uscita*</span>
                                            {!orphanEditState.uscita && <span className="text-[11px] text-destructive font-normal">Mancante</span>}
                                        </Label>
                                        <Input
                                            id="orphan-uscita"
                                            type="time"
                                            className="h-10 text-base font-bold bg-background"
                                            value={orphanEditState.uscita}
                                            onChange={(e) => setOrphanEditState(prev => prev ? ({ ...prev, uscita: e.target.value }) : null)}
                                            placeholder="HH:mm"
                                        />
                                        <p className="text-[11px] text-muted-foreground">Es. 13:30 (fine del turno lavorativo)</p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="orphan-pausa" className="text-xs font-semibold text-muted-foreground">Inizio Pausa (Opzionale)</Label>
                                        <Input
                                            id="orphan-pausa"
                                            type="time"
                                            className="h-9 text-sm bg-background"
                                            value={orphanEditState.pausa}
                                            onChange={(e) => setOrphanEditState(prev => prev ? ({ ...prev, pausa: e.target.value }) : null)}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="orphan-fine-pausa" className="text-xs font-semibold text-muted-foreground">Fine Pausa (Opzionale)</Label>
                                        <Input
                                            id="orphan-fine-pausa"
                                            type="time"
                                            className="h-9 text-sm bg-background"
                                            value={orphanEditState.fine_pausa}
                                            onChange={(e) => setOrphanEditState(prev => prev ? ({ ...prev, fine_pausa: e.target.value }) : null)}
                                        />
                                    </div>
                                </div>

                                <div className="pt-2 border-t space-y-3">
                                    <div className="flex items-center space-x-2">
                                        <Checkbox
                                            id="orphan-ignore-contractual"
                                            checked={orphanEditState.ignoreContractualStart}
                                            onCheckedChange={(checked) => setOrphanEditState(prev => prev ? ({ ...prev, ignoreContractualStart: !!checked }) : null)}
                                        />
                                        <Label htmlFor="orphan-ignore-contractual" className="text-xs sm:text-sm font-normal cursor-pointer">
                                            Ignora orario di inizio contrattuale
                                        </Label>
                                    </div>

                                    <div className="space-y-1">
                                        <Label htmlFor="orphan-makeup-day" className="text-xs font-medium text-muted-foreground">Recupero del Giorno (Opzionale)</Label>
                                        <Input
                                            id="orphan-makeup-day"
                                            type="date"
                                            className="h-9 text-xs"
                                            value={orphanEditState.makeupOfDay}
                                            onChange={(e) => setOrphanEditState(prev => prev ? ({ ...prev, makeupOfDay: e.target.value }) : null)}
                                        />
                                    </div>
                                </div>
                            </div>
                        );
                    })()}

                    <ResponsiveDialogFooter className="flex flex-col-reverse sm:flex-row gap-2 pt-2">
                        <Button variant="outline" onClick={() => setIsEditOrphanOpen(false)} disabled={isSavingOrphan}>
                            Annulla
                        </Button>
                        <Button
                            onClick={handleSaveOrphanEdit}
                            disabled={isSavingOrphan}
                            className="gap-2 bg-primary font-semibold"
                        >
                            {isSavingOrphan ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                            Salva e Unisci Turno
                        </Button>
                    </ResponsiveDialogFooter>
                </ResponsiveDialogContent>
            </ResponsiveDialog>

            <AlertDialog open={isApproveDialogOpen} onOpenChange={(open) => { if (!open) setApprovalContext(null); setIsApproveDialogOpen(open); }}>
                <AlertDialogContent className="w-full max-w-[calc(100vw-2rem)] sm:max-w-3xl md:max-w-4xl lg:max-w-5xl max-h-[94dvh] overflow-y-auto overflow-x-hidden p-6 sm:p-9">
                     <AlertDialogHeader className="space-y-2">
                        <AlertDialogTitle className="text-2xl sm:text-3xl font-bold tracking-tight">Riepilogo e Approvazione Turno</AlertDialogTitle>
                        <AlertDialogDescription className="text-sm sm:text-base text-muted-foreground">Verifica e modifica le ore calcolate prima di approvare il turno. Le ore verranno registrate come richieste separate.</AlertDialogDescription>
                    </AlertDialogHeader>
                    {approvalContext && (
                        <div className="py-4 space-y-5">
                            {approvalContext.shift.events.some(e => e.isAuto) && (
                                <div className="bg-amber-100 dark:bg-amber-900/30 p-3.5 rounded-lg border border-amber-200 flex items-start gap-2.5">
                                    <AlertTriangle className="h-5 w-5 text-amber-600 mt-0.5 shrink-0" />
                                    <div className="text-xs sm:text-sm text-amber-800 dark:text-amber-200">
                                        <p className="font-bold">Attenzione: Timbrature Automatiche</p>
                                        <p>Questo turno contiene timbrature generate dal sistema. Verifica che le ore calcolate siano corrette o usa i suggerimenti dell'operatore nel dettaglio del turno prima di procedere.</p>
                                    </div>
                                </div>
                            )}
                            {!approvalContext.isOvertimeShift && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-muted/20 p-4 rounded-xl border">
                                    <div className="flex items-center space-x-2.5 pt-1">
                                        <Checkbox 
                                            id="ignore-contractual" 
                                            checked={approvalContext.ignoreContractualStart} 
                                            onCheckedChange={(checked) => handleApprovalContextChange('ignoreContractualStart', !!checked)}
                                            className="h-5 w-5"
                                        />
                                        <Label htmlFor="ignore-contractual" className="text-sm sm:text-base font-medium cursor-pointer">
                                            Ignora orario di inizio contrattuale
                                        </Label>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="approve-makeup-day" className="text-xs sm:text-sm font-semibold">Recupero del Giorno (Opzionale)</Label>
                                        <Input id="approve-makeup-day" type="date" className="h-10 sm:h-11 text-sm sm:text-base" value={approvalContext.makeupOfDay} onChange={e => handleApprovalContextChange('makeupOfDay', e.target.value)} />
                                    </div>
                                </div>
                            )}

                            {/* Gestione Manuale Orari di Riferimento (tra parentesi) */}
                            {(() => {
                                const entryEv = approvalContext.shift.events.find(e => e.type === 'entrata');
                                const exitEv = approvalContext.shift.events.find(e => e.type === 'uscita');
                                const realStartStr = entryEv ? format(entryEv.timestamp.toDate(), 'HH:mm') : '--:--';
                                const realEndStr = exitEv ? format(exitEv.timestamp.toDate(), 'HH:mm') : '--:--';

                                let previewStartStr = '--:--';
                                let previewEndStr = '--:--';
                                let previewWorkedMin = 0;

                                if (!approvalContext.isOvertimeShift) {
                                    const regShift = approvalContext.shift as Shift;
                                    const dayToUseDate = approvalContext.makeupOfDay ? parse(approvalContext.makeupOfDay, 'yyyy-MM-dd', new Date()) : regShift.date;
                                    const sched = getScheduleForDate(operator, dayToUseDate);
                                    const evs = buildManualEventsForCalc(
                                        regShift.events,
                                        approvalContext.useManualReferenceTimes,
                                        approvalContext.manualReferenceStart,
                                        approvalContext.manualReferenceEnd,
                                        approvalContext.manualBreak,
                                        regShift.date
                                    );
                                    const details = calculateShiftDetails(evs, sched, approvalContext.ignoreContractualStart, operator);
                                    if (details.calculationStart) previewStartStr = format(details.calculationStart, 'HH:mm');
                                    if (details.calculationEnd) previewEndStr = format(details.calculationEnd, 'HH:mm');
                                    previewWorkedMin = details.workedMinutes;
                                } else {
                                    const otShift = approvalContext.shift as StraordinarioShift;
                                    const evs = buildManualEventsForCalc(
                                        getOvertimeEventsWithManualRef(otShift),
                                        approvalContext.useManualReferenceTimes,
                                        approvalContext.manualReferenceStart,
                                        approvalContext.manualReferenceEnd,
                                        approvalContext.manualBreak,
                                        otShift.date.toDate()
                                    );
                                    const details = calculateShiftDetails(evs, getScheduleForDate(operator, otShift.date.toDate()), false, operator);
                                    if (details.calculationStart) previewStartStr = format(details.calculationStart, 'HH:mm');
                                    if (details.calculationEnd) previewEndStr = format(details.calculationEnd, 'HH:mm');
                                    previewWorkedMin = details.workedMinutes;
                                }

                                return (
                                    <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/50 dark:bg-indigo-950/20 p-4 space-y-3.5">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                            <div className="space-y-0.5">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <Clock className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                                                    <Label htmlFor="approve-manual-ref-switch" className="text-sm sm:text-base font-bold text-indigo-950 dark:text-indigo-100 cursor-pointer">
                                                        Gestione Manuale Orari di Riferimento (tra parentesi)
                                                    </Label>
                                                </div>
                                                <p className="text-xs text-muted-foreground">
                                                    Attiva per impostare manualmente entrata e/o uscita di riferimento (es. 14:16 → 16:16) e calcolare esattamente senza la regola dei :00 / :30.
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2.5 shrink-0">
                                                <span className={cn("text-xs font-semibold", approvalContext.useManualReferenceTimes ? "text-indigo-700 dark:text-indigo-300" : "text-muted-foreground")}>
                                                    {approvalContext.useManualReferenceTimes ? 'Manuale attivo' : 'Automatico (:00/:30)'}
                                                </span>
                                                <Switch
                                                    id="approve-manual-ref-switch"
                                                    checked={approvalContext.useManualReferenceTimes}
                                                    onCheckedChange={(checked) => handleApprovalContextChange('useManualReferenceTimes', checked)}
                                                />
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs bg-background/80 rounded-lg px-3 py-2 border">
                                            <span>
                                                Timbratura reale: <strong className="font-mono">{realStartStr} → {realEndStr}</strong>
                                            </span>
                                            <span className="text-muted-foreground hidden sm:inline">|</span>
                                            <span>
                                                Riferimento calcolo:{' '}
                                                <strong className={cn("font-mono", approvalContext.useManualReferenceTimes ? "text-indigo-600 dark:text-indigo-400" : "text-foreground")}>
                                                    ({previewStartStr}) → ({previewEndStr})
                                                </strong>
                                            </span>
                                            <span className="text-muted-foreground hidden sm:inline">|</span>
                                            <span>
                                                Durata calcolata: <strong className="font-mono text-emerald-700 dark:text-emerald-400">{formatMinutes(previewWorkedMin)}</strong>
                                            </span>
                                        </div>

                                        {approvalContext.useManualReferenceTimes && (
                                            <div className="space-y-3 pt-1">
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                                    <div className="space-y-1.5">
                                                        <Label htmlFor="approve-manual-ref-start" className="text-xs sm:text-sm font-semibold">
                                                            Orario di Riferimento Inizio (es. 14:16)
                                                        </Label>
                                                        <div className="flex gap-2">
                                                            <Input
                                                                id="approve-manual-ref-start"
                                                                type="time"
                                                                step="60"
                                                                className="h-10 sm:h-11 text-base font-mono font-bold bg-background"
                                                                value={approvalContext.manualReferenceStart}
                                                                onChange={(e) => handleApprovalContextChange('manualReferenceStart', e.target.value)}
                                                            />
                                                            {approvalContext.manualReferenceStart && (
                                                                <Button
                                                                    type="button"
                                                                    variant="outline"
                                                                    size="sm"
                                                                    className="h-10 sm:h-11 px-2.5 text-xs shrink-0"
                                                                    title="Lascia vuoto per usare la regola automatica solo sull'entrata"
                                                                    onClick={() => handleApprovalContextChange('manualReferenceStart', '')}
                                                                >
                                                                    Auto
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <Label htmlFor="approve-manual-ref-end" className="text-xs sm:text-sm font-semibold">
                                                            Orario di Riferimento Uscita (es. 16:16)
                                                        </Label>
                                                        <div className="flex gap-2">
                                                            <Input
                                                                id="approve-manual-ref-end"
                                                                type="time"
                                                                step="60"
                                                                className="h-10 sm:h-11 text-base font-mono font-bold bg-background"
                                                                value={approvalContext.manualReferenceEnd}
                                                                onChange={(e) => handleApprovalContextChange('manualReferenceEnd', e.target.value)}
                                                            />
                                                            {approvalContext.manualReferenceEnd && (
                                                                <Button
                                                                    type="button"
                                                                    variant="outline"
                                                                    size="sm"
                                                                    className="h-10 sm:h-11 px-2.5 text-xs shrink-0"
                                                                    title="Lascia vuoto per usare la regola automatica solo sull'uscita"
                                                                    onClick={() => handleApprovalContextChange('manualReferenceEnd', '')}
                                                                >
                                                                    Auto
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        className="h-8 text-xs border-indigo-300 text-indigo-700 hover:bg-indigo-100 dark:text-indigo-300"
                                                        onClick={() => {
                                                            setApprovalContext(prev => {
                                                                if (!prev) return null;
                                                                return recalculateApprovalContext({
                                                                    ...prev,
                                                                    useManualReferenceTimes: true,
                                                                    manualReferenceStart: realStartStr !== '--:--' ? realStartStr : prev.manualReferenceStart,
                                                                    manualReferenceEnd: realEndStr !== '--:--' ? realEndStr : prev.manualReferenceEnd,
                                                                });
                                                            });
                                                        }}
                                                    >
                                                        Usa timbrature reali ({realStartStr} – {realEndStr})
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        className="h-8 text-xs text-muted-foreground"
                                                        onClick={() => handleApprovalContextChange('useManualReferenceTimes', false)}
                                                    >
                                                        Ripristina regola automatica (:00 / :30)
                                                    </Button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                                {!approvalContext.isOvertimeShift && (
                                    <div className="space-y-1.5">
                                        <Label htmlFor="ordinary-hours" className="text-sm sm:text-base font-semibold">Ore Ordinarie Lavorate</Label>
                                        <Input id="ordinary-hours" type="text" inputMode="decimal" className="h-11 sm:h-12 text-base sm:text-lg font-bold" value={approvalContext.ordinaryHours} onChange={(e) => handleApprovalContextChange('ordinaryHours', e.target.value)} />
                                        <p className="text-xs sm:text-sm text-muted-foreground">Ore rientranti nel contratto.</p>
                                    </div>
                                )}
                                <div className="space-y-1.5">
                                    <Label htmlFor="overtime-hours" className="text-sm sm:text-base font-semibold text-amber-600 dark:text-amber-400">Ore di Straordinario</Label>
                                    <Input id="overtime-hours" type="text" inputMode="decimal" className="h-11 sm:h-12 text-base sm:text-lg font-bold text-amber-600 dark:text-amber-400" value={approvalContext.overtimeHours} onChange={(e) => handleApprovalContextChange('overtimeHours', e.target.value)} />
                                    <p className="text-xs sm:text-sm text-muted-foreground">Ore oltre il monte ore giornaliero (es: 0,5 o 1).</p>
                                </div>
                                {!approvalContext.isOvertimeShift && (
                                    <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                                        <Label htmlFor="leave-hours" className="text-sm sm:text-base font-semibold">Ore Ammanco / Permesso</Label>
                                        <div className="flex gap-2 items-center">
                                            <Input id="leave-hours" type="text" inputMode="decimal" className="h-11 sm:h-12 text-base sm:text-lg font-bold flex-1" value={approvalContext.leaveHours} onChange={(e) => handleApprovalContextChange('leaveHours', e.target.value)} />
                                            <Button variant="outline" size="sm" className="h-11 sm:h-12 px-3.5 text-xs sm:text-sm font-semibold" type="button" onClick={() => {
                                                handleApprovalContextChange('leaveHours', '0');
                                                handleApprovalContextChange('createLeaveRequest', false);
                                                handleApprovalContextChange('createOvertimeRecovery', false);
                                            }}>Azzera</Button>
                                        </div>
                                        <p className="text-xs sm:text-sm text-muted-foreground">Ore mancanti rispetto al monte ore.</p>
                                    </div>
                                )}
                            </div>

                            {!approvalContext.isOvertimeShift && parseHoursInput(approvalContext.leaveHours || '0') > 0 && (
                                <div className="flex flex-col sm:flex-row gap-3 bg-muted/40 p-3.5 rounded-xl border border-border">
                                    <div className="flex items-center space-x-2.5 flex-1">
                                        <Checkbox 
                                            id="include-leave" 
                                            checked={approvalContext.createLeaveRequest} 
                                            onCheckedChange={(checked) => {
                                                handleApprovalContextChange('createLeaveRequest', !!checked);
                                                if (checked) handleApprovalContextChange('createOvertimeRecovery', false);
                                            }} 
                                            className="h-5 w-5"
                                        />
                                        <Label htmlFor="include-leave" className="text-sm sm:text-base font-medium cursor-pointer">
                                            Crea richiesta di permesso per queste ore
                                        </Label>
                                    </div>
                                    <div className="flex items-center space-x-2.5 flex-1">
                                        <Checkbox 
                                            id="recover-overtime" 
                                            checked={approvalContext.createOvertimeRecovery} 
                                            onCheckedChange={(checked) => {
                                                handleApprovalContextChange('createOvertimeRecovery', !!checked);
                                                if (checked) handleApprovalContextChange('createLeaveRequest', false);
                                            }} 
                                            className="h-5 w-5"
                                        />
                                        <div className="grid gap-0.5 leading-none">
                                            <Label htmlFor="recover-overtime" className="text-sm sm:text-base font-medium cursor-pointer">
                                                Recupera ore da straordinari
                                            </Label>
                                            <p className="text-xs text-muted-foreground">
                                                (Disponibili: {monthlySummary.overtimeHours}h questo mese)
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Anteprima Notifica Operatore in Tempo Reale & Modificabile */}
                            {(() => {
                                const previewShiftDate = approvalContext?.shift?.date 
                                    ? (approvalContext.shift.date instanceof Date 
                                        ? approvalContext.shift.date 
                                        : (approvalContext.shift.date as any).toDate 
                                            ? (approvalContext.shift.date as any).toDate() 
                                            : new Date((approvalContext.shift.date as any).seconds * 1000))
                                    : new Date();
                                const previewDateFormatted = format(previewShiftDate, 'dd MMMM', { locale: it });
                                const previewOrd = parseHoursInput(approvalContext?.ordinaryHours || '0');
                                const previewStraord = parseHoursInput(approvalContext?.overtimeHours || '0');
                                const previewOrdText = formatHoursLabel(previewOrd, 'ordinarie');
                                const previewStraordText = formatHoursLabel(previewStraord, 'straordinarie');
                                const previewTotale = formatHoursLabel(previewOrd + previewStraord, 'totale');

                                const tplTitle = notifSettings.templateShiftApprovedTitle || DEFAULT_NOTIFICATION_SETTINGS.templateShiftApprovedTitle || 'Turno Approvato ✅';
                                const tplBody = notifSettings.templateShiftApprovedBody || DEFAULT_NOTIFICATION_SETTINGS.templateShiftApprovedBody || "Ciao {operatore}. Il tuo turno del {data} è stato approvato dall'amministratore. Totale: {ordinarie} e {straordinarie}.";

                                const livePreviewTitle = applyTemplate(tplTitle, {
                                    operatore: `${operator.firstName} ${operator.lastName}`.trim(),
                                    data: previewDateFormatted,
                                    ordinarie: previewOrdText,
                                    straordinarie: previewStraordText,
                                    totale: previewTotale,
                                    ore: previewTotale,
                                });

                                const livePreviewBody = applyTemplate(tplBody, {
                                    operatore: `${operator.firstName} ${operator.lastName}`.trim(),
                                    data: previewDateFormatted,
                                    ordinarie: previewOrdText,
                                    straordinarie: previewStraordText,
                                    totale: previewTotale,
                                    ore: previewTotale,
                                });

                                const currentTitleValue = approvalContext.customNotificationTitle !== undefined
                                    ? approvalContext.customNotificationTitle
                                    : livePreviewTitle;

                                const currentBodyValue = approvalContext.customNotificationBody !== undefined
                                    ? approvalContext.customNotificationBody
                                    : livePreviewBody;

                                const isBodyModified = (approvalContext.customNotificationBody !== undefined && approvalContext.customNotificationBody !== livePreviewBody) ||
                                    (approvalContext.customNotificationTitle !== undefined && approvalContext.customNotificationTitle !== livePreviewTitle);

                                return (
                                    <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 sm:p-5 space-y-3.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm sm:text-base font-bold text-primary">
                                            <div className="flex items-center gap-2">
                                                <BellRing className="h-5 w-5 text-primary" />
                                                <span>Anteprima Messaggio all'Operatore (Personalizzabile) 📱</span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                {isBodyModified && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => {
                                                            handleApprovalContextChange('customNotificationBody', undefined);
                                                            handleApprovalContextChange('customNotificationTitle', undefined);
                                                        }}
                                                        className="h-7 px-2.5 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:text-foreground underline"
                                                        title="Ripristina il messaggio automatico generato dal modello"
                                                    >
                                                        Ripristina da Modello
                                                    </Button>
                                                )}
                                                {approvalContext.isPreviouslyApproved ? (
                                                    <Badge variant="outline" className="text-xs bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-300">Turno già approvato (opzione principale: senza notifica)</Badge>
                                                ) : (
                                                    <Badge variant="outline" className="text-xs bg-background py-0.5 px-2">Inviata con "Approva e Invia Notifica"</Badge>
                                                )}
                                            </div>
                                        </div>

                                        <div className="space-y-3">
                                            <div>
                                                <Label htmlFor="preview-msg-title" className="text-xs sm:text-sm font-semibold text-muted-foreground">
                                                    Titolo Notifica
                                                </Label>
                                                <Input
                                                    id="preview-msg-title"
                                                    value={currentTitleValue}
                                                    onChange={(e) => handleApprovalContextChange('customNotificationTitle', e.target.value)}
                                                    className="h-10 sm:h-11 text-sm sm:text-base font-semibold bg-background mt-1"
                                                    placeholder="Titolo della notifica..."
                                                />
                                            </div>

                                            <div>
                                                <Label htmlFor="preview-msg-body" className="text-xs sm:text-sm font-semibold text-muted-foreground flex items-center justify-between">
                                                    <span>Testo Messaggio Notifica (puoi modificarlo liberamente qui prima di inviare)</span>
                                                    {isBodyModified && <span className="text-xs text-amber-500 font-medium">Modificato manualmente</span>}
                                                </Label>
                                                <Textarea
                                                    id="preview-msg-body"
                                                    value={currentBodyValue}
                                                    onChange={(e) => handleApprovalContextChange('customNotificationBody', e.target.value)}
                                                    className="text-sm sm:text-base min-h-[90px] sm:min-h-[105px] bg-background leading-relaxed mt-1 resize-y font-normal p-3"
                                                    placeholder="Scrivi o personalizza il messaggio per l'operatore..."
                                                />
                                            </div>
                                        </div>
                                    </div>
                                );
                            })()}
                        </div>
                    )}
                     <AlertDialogFooter className="flex flex-col-reverse sm:flex-row gap-2.5 pt-3">
                        <AlertDialogCancel className="w-full sm:w-auto h-11 sm:h-12 text-sm sm:text-base px-5">Annulla</AlertDialogCancel>
                        {approvalContext?.isPreviouslyApproved ? (
                            <>
                                <Button 
                                    type="button" 
                                    variant="outline" 
                                    onClick={() => handleApprovalClick(approvalContext, true)} 
                                    disabled={isProcessingApprove} 
                                    className="w-full sm:w-auto h-11 sm:h-12 text-sm sm:text-base px-5 gap-2"
                                >
                                    <Bell className="h-4 w-4" /> Approva e Invia Notifica
                                </Button>
                                <AlertDialogAction 
                                    onClick={() => handleApprovalClick(approvalContext, false)} 
                                    disabled={isProcessingApprove} 
                                    className="w-full sm:w-auto h-11 sm:h-12 text-sm sm:text-base px-6 bg-primary text-primary-foreground font-bold shadow-sm"
                                >
                                    Approva Senza Notificare
                                </AlertDialogAction>
                            </>
                        ) : (
                            <>
                                <Button 
                                    type="button" 
                                    variant="outline" 
                                    onClick={() => handleApprovalClick(approvalContext, false)} 
                                    disabled={isProcessingApprove} 
                                    className="w-full sm:w-auto h-11 sm:h-12 text-sm sm:text-base px-5"
                                >
                                    Approva Senza Notificare
                                </Button>
                                <AlertDialogAction 
                                    onClick={() => handleApprovalClick(approvalContext, true)} 
                                    disabled={isProcessingApprove} 
                                    className="w-full sm:w-auto h-11 sm:h-12 text-sm sm:text-base px-6 gap-2 bg-primary text-primary-foreground font-bold shadow-sm"
                                >
                                    <Bell className="h-5 w-5" /> Approva e Invia Notifica
                                </AlertDialogAction>
                            </>
                        )}
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            
            <AlertDialog open={isMissingBreakConfirmOpen} onOpenChange={setIsMissingBreakConfirmOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Pausa Mancante</AlertDialogTitle>
                        <AlertDialogDescription>Nessuna pausa registrata per questo turno. Vuoi aggiungerla manualmente?</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <Button variant="outline" onClick={handleApproveWithoutBreak}>No, approva senza</Button>
                        <Button onClick={handleOpenAddBreakDialog}>Sì, aggiungi</Button>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

             <AlertDialog open={isConfirmingNoLeave} onOpenChange={setIsConfirmingNoLeave}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Conferma Approvazione</AlertDialogTitle>
                        <AlertDialogDescription>Ci sono ore di ammanco per questo turno. Sei sicuro di voler approvare senza creare una richiesta di permesso?</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Annulla</AlertDialogCancel>
                        <AlertDialogAction onClick={handleConfirmApprove}>Conferma</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <ResponsiveDialog open={isAddBreakDialogOpen} onOpenChange={setIsAddBreakDialogOpen}>
                <ResponsiveDialogContent>
                    <ResponsiveDialogHeader>
                        <ResponsiveDialogTitle>Aggiungi Pausa Manuale</ResponsiveDialogTitle>
                        <ResponsiveDialogDescription>Inserisci gli orari o usa l'opzione standard.</ResponsiveDialogDescription>
                    </ResponsiveDialogHeader>
                    <div className="grid gap-4 py-4">
                        <div className="flex items-center space-x-2">
                            <Checkbox
                                id="standard-break"
                                checked={breakTimes.start === '12:30' && breakTimes.end === '13:30'}
                                onCheckedChange={(checked) => {
                                    if (checked) {
                                        setBreakTimes({ start: '12:30', end: '13:30' });
                                    } else {
                                        setBreakTimes({ start: '', end: '' });
                                    }
                                }}
                            />
                            <Label htmlFor="standard-break" className="text-sm font-normal cursor-pointer">
                                Applica pausa standard (12:30 - 13:30)
                            </Label>
                        </div>
                        <Separator />
                        <div className="grid grid-cols-2 gap-4">
                             <div className="space-y-2">
                                <Label htmlFor="break-start">Inizio Pausa</Label>
                                <Input id="break-start" type="time" value={breakTimes.start} onChange={e => setBreakTimes(p => ({...p, start: e.target.value}))} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="break-end">Fine Pausa</Label>
                                <Input id="break-end" type="time" value={breakTimes.end} onChange={e => setBreakTimes(p => ({...p, end: e.target.value}))} />
                            </div>
                        </div>
                    </div>
                    <ResponsiveDialogFooter>
                        <Button variant="outline" onClick={() => setIsAddBreakDialogOpen(false)}>Annulla</Button>
                        <Button onClick={handleAddBreakAndReload} disabled={isProcessingApprove}>Aggiungi Pausa</Button>
                    </ResponsiveDialogFooter>
                </ResponsiveDialogContent>
            </ResponsiveDialog>

             <AlertDialog open={isOvertimeMissingBreakConfirmOpen} onOpenChange={setIsOvertimeMissingBreakConfirmOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Pausa Mancante (Straordinario)</AlertDialogTitle>
                        <AlertDialogDescription>Nessuna pausa registrata per questo turno straordinario. Vuoi aggiungerla manualmente?</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <Button variant="outline" onClick={handleApproveOvertimeWithoutBreak}>No, approva senza</Button>
                        <Button onClick={handleAddOvertimeBreak}>Sì, aggiungi</Button>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

             <ResponsiveDialog open={isOvertimeAddBreakDialogOpen} onOpenChange={setIsOvertimeAddBreakDialogOpen}>
                <ResponsiveDialogContent>
                    <ResponsiveDialogHeader>
                        <ResponsiveDialogTitle>Aggiungi Pausa Manuale (Straordinario)</ResponsiveDialogTitle>
                        <ResponsiveDialogDescription>Inserisci gli orari o usa l'opzione standard.</ResponsiveDialogDescription>
                    </ResponsiveDialogHeader>
                    <div className="grid gap-4 py-4">
                         <div className="flex items-center space-x-2">
                            <Checkbox
                                id="standard-break-overtime"
                                checked={breakTimes.start === '12:30' && breakTimes.end === '13:30'}
                                onCheckedChange={(checked) => {
                                    if (checked) {
                                        setBreakTimes({ start: '12:30', end: '13:30' });
                                    } else {
                                        setBreakTimes({ start: '', end: '' });
                                    }
                                }}
                            />
                            <Label htmlFor="standard-break-overtime" className="text-sm font-normal cursor-pointer">
                                Applica pausa standard (12:30 - 13:30)
                            </Label>
                        </div>
                        <Separator />
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="overtime-break-start">Inizio Pausa</Label>
                                <Input id="overtime-break-start" type="time" value={breakTimes.start} onChange={e => setBreakTimes(p => ({...p, start: e.target.value}))} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="overtime-break-end">Fine Pausa</Label>
                                <Input id="overtime-break-end" type="time" value={breakTimes.end} onChange={e => setBreakTimes(p => ({...p, end: e.target.value}))} />
                            </div>
                        </div>
                    </div>
                    <ResponsiveDialogFooter>
                        <Button variant="outline" onClick={() => setIsOvertimeAddBreakDialogOpen(false)}>Annulla</Button>
                        <Button onClick={handleConfirmAddOvertimeBreak}>Aggiungi e Approva</Button>
                    </ResponsiveDialogFooter>
                </ResponsiveDialogContent>
            </ResponsiveDialog>


            <AlertDialog open={isDeleteTimbraturaDialogOpen} onOpenChange={setIsDeleteTimbraturaDialogOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader><AlertDialogTitle>Eliminare questa timbratura?</AlertDialogTitle><AlertDialogDescription>L'azione è permanente e non può essere annullata.</AlertDialogDescription></AlertDialogHeader>
                    <AlertDialogFooter><AlertDialogCancel onClick={() => setDeletingTimbratura(null)}>Annulla</AlertDialogCancel><AlertDialogAction onClick={handleConfirmDeleteTimbratura}>Elimina</AlertDialogAction></AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <ResponsiveDialog open={isHelpOpen} onOpenChange={setIsHelpOpen}>
                <ResponsiveDialogContent>
                    <ResponsiveDialogHeader>
                        <ResponsiveDialogTitle>Guida alla Gestione Turni</ResponsiveDialogTitle>
                        <ResponsiveDialogDescription>
                            Come approvare, modificare e calcolare i turni degli operatori.
                        </ResponsiveDialogDescription>
                    </ResponsiveDialogHeader>
                    <div className="py-4 space-y-4 text-sm">
                        <div>
                            <h4 className="font-semibold mb-1 text-primary">Approvazione Turni e Notifiche</h4>
                            <p className="text-muted-foreground leading-relaxed">
                                I turni in stato "in sospeso" richiedono la tua verifica. Alla <strong>prima approvazione</strong> del turno, l'opzione predefinita evidenziata è <em>"Approva e Invia Notifica"</em> per informare tempestivamente l'operatore. Se invece riapri un turno già approvato (cliccando sull'occhio) e ne modifichi gli orari, il sistema propone automaticamente come prima opzione <em>"Approva Senza Notificare"</em> per non inviare notifiche ridondanti.
                            </p>
                        </div>
                        <div>
                            <h4 className="font-semibold mb-1 text-primary">Rettifiche e Modifiche Silenziose</h4>
                            <p className="text-muted-foreground leading-relaxed">
                                Quando correggi orari, applichi una rettifica o aggiungi timbrature mancanti, non parte alcuna notifica automatica. L'operatore visualizza direttamente nel proprio profilo solo gli orari definitivi e confermati approvati dall'amministratore.
                            </p>
                        </div>
                         <div>
                            <h4 className="font-semibold mb-1">Turni di Recupero/Anticipo</h4>
                            <p className="text-muted-foreground">
                                Se un operatore timbra in un giorno non lavorativo e lo indica come "Recupero/Anticipo", vedrai una nota specifica nel riepilogo del turno (es. "Recupero di Lunedì"). Il calcolo delle ore ordinarie si baserà sul giorno originale, garantendo un conteggio corretto.
                            </p>
                        </div>
                        <div>
                            <h4 className="font-semibold mb-1">Gestione Pause</h4>
                            <p className="text-muted-foreground">
                               Se per un turno è prevista una pausa obbligatoria ma non è stata registrata, il sistema ti chiederà se vuoi aggiungerla manualmente prima di approvare.
                            </p>
                        </div>
                        <div>
                            <h4 className="font-semibold mb-1">Calcolo Ore Ordinarie</h4>
                            <p className="text-muted-foreground">
                                Di default il sistema arrotonda gli orari di entrata e uscita ai :00 o :30 per calcolare le ore ordinarie. Nel dettaglio del turno o durante l'approvazione puoi attivare la "Gestione Manuale Orari di Riferimento" per impostare entrata e uscita esatte al minuto (es. 14:16 → 16:16) senza applicare arrotondamenti.
                            </p>
                        </div>
                        <div>
                            <h4 className="font-semibold mb-1">Modifica e Aggiunta Manuale</h4>
                             <p className="text-muted-foreground">
                                Puoi modificare qualsiasi timbratura di un turno o aggiungere un intero turno manualmente, specificando anche se si tratta di un recupero, in caso di dimenticanze o errori da parte dell'operatore.
                            </p>
                        </div>
                    </div>
                </ResponsiveDialogContent>
            </ResponsiveDialog>
            
            <AlertDialog open={isCleanConfirmOpen} onOpenChange={setIsCleanConfirmOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Confermi la pulizia del mese?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Questa azione eliminerà tutte le timbrature, i turni straordinari, le note e le richieste di permesso per il mese di {format(currentMonth, 'MMMM yyyy', { locale: it })}. 
                            L'operazione è irreversibile.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Annulla</AlertDialogCancel>
                        <AlertDialogAction onClick={handleCleanMonth} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                            Pulisci Mese
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <Dialog open={!!editingNote} onOpenChange={(open) => !open && setEditingNote(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Modifica Nota Giornaliera</DialogTitle>
                        <DialogDescription>
                            Aggiungi o modifica la nota per il giorno {editingNote ? format(editingNote.date, 'PPP', { locale: it }) : ''}.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4">
                        <Label htmlFor="note-content">Nota</Label>
                        <Input
                            id="note-content"
                            value={noteContent}
                            onChange={(e) => setNoteContent(e.target.value)}
                            placeholder="Es: Assenza giustificata"
                        />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setEditingNote(null)}>Annulla</Button>
                        <Button onClick={handleSaveNote}>Salva Nota</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={!!addRequestContext} onOpenChange={(open) => !open && setAddRequestContext(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Aggiungi Richiesta</DialogTitle>
                        {addRequestContext && (
                            <DialogDescription>
                                Giustifica il giorno {format(addRequestContext.date, 'PPP', { locale: it })} aggiungendo una richiesta.
                            </DialogDescription>
                        )}
                    </DialogHeader>
                    {addRequestContext && (
                        <div className="py-4 space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor="request-type">Tipo di Richiesta</Label>
                                <Select 
                                    value={addRequestContext.type} 
                                    onValueChange={(v) => setAddRequestContext(p => p ? {...p, type: v as any} : null)}
                                >
                                    <SelectTrigger id="request-type">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="ferie">Ferie</SelectItem>
                                        <SelectItem value="malattia">Malattia</SelectItem>
                                        <SelectItem value="permesso">Permesso</SelectItem>
                                        <SelectItem value="assenza">Assenza</SelectItem>
                                        <SelectItem value="festivita">🎉 Festività</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            {addRequestContext.type === 'permesso' && (
                                <div className="space-y-2">
                                    <Label htmlFor="request-hours">Ore di Permesso</Label>
                                    <Input 
                                        id="request-hours"
                                        type="number"
                                        value={addRequestContext.hours || ''}
                                        onChange={(e) => setAddRequestContext(p => p ? {...p, hours: e.target.value} : null)}
                                        placeholder="Es. 4"
                                    />
                                </div>
                            )}
                            <div className="space-y-2">
                                <Label htmlFor="request-reason">Motivazione (opzionale)</Label>
                                <Textarea
                                    id="request-reason"
                                    value={addRequestContext.reason || ''}
                                    onChange={(e) => setAddRequestContext(p => p ? {...p, reason: e.target.value} : null)}
                                    placeholder="Aggiungi una nota..."
                                />
                            </div>
                        </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setAddRequestContext(null)}>Annulla</Button>
                        <Button onClick={handleAddRequest}>Aggiungi e Approva</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={isLeaveBalanceDialogOpen} onOpenChange={setIsLeaveBalanceDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <form onSubmit={handleSaveLeaveBalance}>
                        <DialogHeader>
                            <DialogTitle>Modifica Saldi Ferie & Permessi</DialogTitle>
                            <DialogDescription>
                                Imposta manualmente i saldi residui e la maturazione mensile automatica per {operator.firstName} {operator.lastName} (visibile solo all'amministratore).
                            </DialogDescription>
                        </DialogHeader>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4">
                            <div className="space-y-1.5">
                                <Label htmlFor="eom-ferieBalance">Ferie Residue (ore)</Label>
                                <Input
                                    id="eom-ferieBalance"
                                    type="number"
                                    step="0.5"
                                    value={leaveBalanceForm.ferieBalance}
                                    onChange={(e) => setLeaveBalanceForm(prev => ({ ...prev, ferieBalance: e.target.value }))}
                                />
                                <p className="text-[11px] text-muted-foreground">
                                    Equivalente: {formatFerieHoursWithDays(parseFloat(leaveBalanceForm.ferieBalance.replace(',', '.')) || 0, operator)}
                                </p>
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="eom-ferieAccrual">Maturazione Ferie (ore/mese)</Label>
                                <Input
                                    id="eom-ferieAccrual"
                                    type="number"
                                    step="0.5"
                                    min="0"
                                    value={leaveBalanceForm.ferieMonthlyAccrual}
                                    onChange={(e) => setLeaveBalanceForm(prev => ({ ...prev, ferieMonthlyAccrual: e.target.value }))}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="eom-permessiBalance">Permessi Ex.Fest. (h)</Label>
                                <Input
                                    id="eom-permessiBalance"
                                    type="number"
                                    step="0.01"
                                    value={leaveBalanceForm.permessiBalance}
                                    onChange={(e) => setLeaveBalanceForm(prev => ({ ...prev, permessiBalance: e.target.value }))}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="eom-permessiAccrual">Maturazione Permessi (h/mese)</Label>
                                <Input
                                    id="eom-permessiAccrual"
                                    type="number"
                                    step="0.5"
                                    min="0"
                                    value={leaveBalanceForm.permessiMonthlyAccrual}
                                    onChange={(e) => setLeaveBalanceForm(prev => ({ ...prev, permessiMonthlyAccrual: e.target.value }))}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="eom-rolBalance">Permessi ROL/PAR (h)</Label>
                                <Input
                                    id="eom-rolBalance"
                                    type="number"
                                    step="0.01"
                                    value={leaveBalanceForm.rolBalance}
                                    onChange={(e) => setLeaveBalanceForm(prev => ({ ...prev, rolBalance: e.target.value }))}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="eom-bancaOreBalance">Banca Ore (h)</Label>
                                <Input
                                    id="eom-bancaOreBalance"
                                    type="number"
                                    step="0.01"
                                    value={leaveBalanceForm.bancaOreBalance}
                                    onChange={(e) => setLeaveBalanceForm(prev => ({ ...prev, bancaOreBalance: e.target.value }))}
                                />
                            </div>
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setIsLeaveBalanceDialogOpen(false)}>Annulla</Button>
                            <Button type="submit" disabled={isSavingLeaveBalance}>
                                {isSavingLeaveBalance && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Salva Saldi
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!requestToApprove} onOpenChange={(open) => !open && setRequestToApprove(null)}>
                <AlertDialogContent className="w-full max-w-[calc(100vw-2rem)] sm:max-w-2xl md:max-w-3xl p-6">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2">
                            <CheckCircle className="h-5 w-5 text-green-600" /> 
                            Approva Richiesta {requestToApprove?.type ? `(${requestToApprove.type.toUpperCase()})` : ''}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            Stai approvando la richiesta di {requestToApprove?.type} per {operator.firstName} {operator.lastName}.
                        </AlertDialogDescription>
                    </AlertDialogHeader>

                    {/* Scelta se Retribuita o Meno */}
                    <div className="flex items-center justify-between p-3.5 rounded-xl border bg-slate-50 dark:bg-slate-900 my-2">
                        <div className="space-y-0.5 pr-2">
                            <Label htmlFor="single-is-paid" className="font-bold text-sm cursor-pointer">
                                Richiesta Retribuita
                            </Label>
                            <p className="text-xs text-muted-foreground">
                                {isPaidForApproval
                                    ? 'Verrà applicata la tariffa contrattuale (costo a carico azienda).'
                                    : 'Non retribuita (costo calcolato a 0€).'}
                            </p>
                        </div>
                        <Switch
                            id="single-is-paid"
                            checked={isPaidForApproval}
                            onCheckedChange={setIsPaidForApproval}
                        />
                    </div>

                    <AlertDialogFooter className="flex-col sm:flex-row sm:flex-wrap justify-end gap-2">
                        <AlertDialogCancel>Annulla</AlertDialogCancel>
                        {requestToApprove && requestToApprove.type !== 'festivita' && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                    const req = requestToApprove;
                                    setRequestToApprove(null);
                                    handleOpenRequestEditDialog(req);
                                }}
                                className="gap-1.5 text-blue-600 border-blue-200 hover:bg-blue-50"
                            >
                                <Pencil className="h-4 w-4" /> Modifica Richiesta
                            </Button>
                        )}
                        {requestToApprove?.type === 'malattia' ? (
                            <AlertDialogAction 
                                onClick={() => { 
                                    if (requestToApprove) handleApproveRequest(requestToApprove, false, isPaidForApproval); 
                                    setRequestToApprove(null); 
                                }} 
                                className="gap-1.5 bg-green-600 hover:bg-green-700 text-white"
                            >
                                <CheckCircle className="h-4 w-4" /> Approva Malattia
                            </AlertDialogAction>
                        ) : (
                            <>
                                <Button 
                                    variant="outline" 
                                    onClick={() => { 
                                        if (requestToApprove) handleApproveRequest(requestToApprove, false, isPaidForApproval); 
                                        setRequestToApprove(null); 
                                    }}
                                >
                                    Approva Senza Notificare
                                </Button>
                                <AlertDialogAction 
                                    onClick={() => { 
                                        if (requestToApprove) handleApproveRequest(requestToApprove, true, isPaidForApproval); 
                                        setRequestToApprove(null); 
                                    }} 
                                    className="gap-1.5"
                                >
                                    <Bell className="h-4 w-4" /> Approva e Invia Notifica
                                </AlertDialogAction>
                            </>
                        )}
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Dialog Approvazione Massiva Selezionate */}
            <AlertDialog open={isBatchApprovalOpen} onOpenChange={setIsBatchApprovalOpen}>
                <AlertDialogContent className="w-full max-w-[calc(100vw-2rem)] sm:max-w-2xl md:max-w-3xl p-6">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2">
                            <CheckCircle className="h-5 w-5 text-green-600" />
                            Approva {selectedRequestIds.size} Richieste Selezionate
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            Stai per approvare {selectedRequestIds.size} richieste contemporaneamente per {operator.firstName} {operator.lastName}.
                        </AlertDialogDescription>
                    </AlertDialogHeader>

                    {/* Scelta se Retribuite o Meno per tutte le selezionate */}
                    <div className="flex items-center justify-between p-3.5 rounded-xl border bg-slate-50 dark:bg-slate-900 my-2">
                        <div className="space-y-0.5 pr-2">
                            <Label htmlFor="batch-is-paid" className="font-bold text-sm cursor-pointer">
                                Richieste Retribuite
                            </Label>
                            <p className="text-xs text-muted-foreground">
                                {isPaidForApproval
                                    ? 'Applica la tariffa contrattuale oraria/malattia su tutte le richieste selezionate.'
                                    : 'Non retribuite (costo calcolato a 0€ per tutte le richieste).'}
                            </p>
                        </div>
                        <Switch
                            id="batch-is-paid"
                            checked={isPaidForApproval}
                            onCheckedChange={setIsPaidForApproval}
                        />
                    </div>

                    <AlertDialogFooter className="flex-col sm:flex-row sm:flex-wrap justify-end gap-2">
                        <AlertDialogCancel disabled={isBatchApproving}>Annulla</AlertDialogCancel>
                        {pendingRequests.filter(r => selectedRequestIds.has(r.id)).every(r => r.type === 'malattia') ? (
                            <AlertDialogAction
                                disabled={isBatchApproving}
                                onClick={(e) => {
                                    e.preventDefault();
                                    handleBatchApprove(false);
                                }}
                                className="gap-1.5 bg-green-600 hover:bg-green-700 text-white"
                            >
                                {isBatchApproving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                                Approva Malattie Selezionate
                            </AlertDialogAction>
                        ) : (
                            <>
                                <Button
                                    variant="outline"
                                    disabled={isBatchApproving}
                                    onClick={() => handleBatchApprove(false)}
                                >
                                    Approva Senza Notificare
                                </Button>
                                <AlertDialogAction
                                    disabled={isBatchApproving}
                                    onClick={(e) => {
                                        e.preventDefault();
                                        handleBatchApprove(true);
                                    }}
                                    className="gap-1.5"
                                >
                                    {isBatchApproving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}
                                    Approva e Invia Notifiche
                                </AlertDialogAction>
                            </>
                        )}
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog open={!!requestToDelete} onOpenChange={(open) => !open && setRequestToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Sei sicuro?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Questa azione eliminerà la richiesta in modo permanente. L'azione non può essere annullata.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Annulla</AlertDialogCancel>
                        <AlertDialogAction onClick={() => handleDeleteRequest()}>Elimina</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Dialogo dedicato per Gestione Festività Nazionale (Solo Amministratore) */}
            <ResponsiveDialog open={!!festivitaDialogState} onOpenChange={(open) => !open && setFestivitaDialogState(null)}>
                <ResponsiveDialogContent className="sm:max-w-lg">
                    <ResponsiveDialogHeader>
                        <ResponsiveDialogTitle className="flex items-center gap-2 text-lg font-bold text-indigo-800 dark:text-indigo-300">
                            <span>🎉 Gestione Festività Nazionale</span>
                        </ResponsiveDialogTitle>
                        {festivitaDialogState && (
                            <ResponsiveDialogDescription className="text-xs">
                                <strong>{format(festivitaDialogState.date, 'EEEE d MMMM yyyy', { locale: it })}</strong> ({festivitaDialogState.holidayName}) — Operatore: <strong>{operator.firstName} {operator.lastName}</strong>
                            </ResponsiveDialogDescription>
                        )}
                    </ResponsiveDialogHeader>

                    {festivitaDialogState && (
                        <div className="space-y-4 py-2">
                            <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/60 dark:bg-indigo-950/30 text-xs text-indigo-900 dark:text-indigo-200">
                                💡 <strong>Opzione riservata all'Amministratore:</strong> l'operatore e il titolare con WorkForce Hub non vedono questa richiesta, ma vedranno esclusivamente l'importo aggiunto nel totale del mese.
                            </div>

                            {/* 1. Scelta Contabilizzazione */}
                            <div className="space-y-2">
                                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">1. Contabilizzazione Giornata</Label>
                                <div className="grid grid-cols-2 gap-2.5">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const rate = operator.hourlyRate || 0;
                                            const currentHours = festivitaDialogState.hours > 0 ? festivitaDialogState.hours : 1;
                                            const currentAmt = parseFloat(String(festivitaDialogState.amount).replace(',', '.')) || 0;
                                            setFestivitaDialogState(prev => prev ? ({
                                                ...prev,
                                                isPaid: true,
                                                hours: currentHours,
                                                amount: currentAmt > 0 ? prev.amount : (currentHours * rate).toFixed(2)
                                            }) : null);
                                        }}
                                        className={cn(
                                            "p-3 rounded-xl border text-left transition-all flex items-center gap-2.5",
                                            festivitaDialogState.isPaid
                                                ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 ring-2 ring-emerald-500/20 font-bold"
                                                : "border-border hover:bg-muted/50 text-muted-foreground"
                                        )}
                                    >
                                        <CheckCircle2 className={cn("h-5 w-5 shrink-0", festivitaDialogState.isPaid ? "text-emerald-600" : "text-muted-foreground")} />
                                        <div>
                                            <div className="text-sm font-bold">Contabilizza (Pagata)</div>
                                            <div className="text-[11px] opacity-80">Aggiungi importo al mese</div>
                                        </div>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setFestivitaDialogState(prev => prev ? ({
                                            ...prev,
                                            isPaid: false,
                                            amount: '0.00'
                                        }) : null)}
                                        className={cn(
                                            "p-3 rounded-xl border text-left transition-all flex items-center gap-2.5",
                                            !festivitaDialogState.isPaid
                                                ? "border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 ring-2 ring-rose-500/20 font-bold"
                                                : "border-border hover:bg-muted/50 text-muted-foreground"
                                        )}
                                    >
                                        <XCircle className={cn("h-5 w-5 shrink-0", !festivitaDialogState.isPaid ? "text-rose-600" : "text-muted-foreground")} />
                                        <div>
                                            <div className="text-sm font-bold">Non Contabilizzare</div>
                                            <div className="text-[11px] opacity-80">Importo € 0,00</div>
                                        </div>
                                    </button>
                                </div>
                            </div>

                            {festivitaDialogState.isPaid && (
                                <>
                                    {/* 2. Tipologia Festività (Goduta / Non Goduta) */}
                                    <div className="space-y-2">
                                        <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">2. Tipologia Festività</Label>
                                        <div className="grid grid-cols-2 gap-2.5">
                                            <button
                                                type="button"
                                                onClick={() => setFestivitaDialogState(prev => prev ? ({ ...prev, festivitaSubType: 'goduta' }) : null)}
                                                className={cn(
                                                    "p-2.5 rounded-xl border text-center text-xs font-bold transition-all",
                                                    festivitaDialogState.festivitaSubType === 'goduta'
                                                        ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 ring-2 ring-indigo-500/20"
                                                        : "border-border hover:bg-muted/50 text-muted-foreground"
                                                )}
                                            >
                                                🏖️ Festività Goduta
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setFestivitaDialogState(prev => prev ? ({ ...prev, festivitaSubType: 'non_goduta' }) : null)}
                                                className={cn(
                                                    "p-2.5 rounded-xl border text-center text-xs font-bold transition-all",
                                                    festivitaDialogState.festivitaSubType === 'non_goduta'
                                                        ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 ring-2 ring-indigo-500/20"
                                                        : "border-border hover:bg-muted/50 text-muted-foreground"
                                                )}
                                            >
                                                💼 Festività Non Goduta
                                            </button>
                                        </div>
                                    </div>

                                    {/* 3. Ore e Importo (€) Modificabile */}
                                    <div className="p-3.5 rounded-xl border bg-slate-50 dark:bg-slate-900 space-y-3">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-bold text-foreground">
                                                Tariffa Oraria Contratto: <strong className="text-emerald-600">€ {(operator.hourlyRate || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/h</strong>
                                            </span>
                                            <div className="flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const rate = operator.hourlyRate || 0;
                                                        setFestivitaDialogState(prev => prev ? ({
                                                            ...prev,
                                                            hours: 1,
                                                            amount: (1 * rate).toFixed(2)
                                                        }) : null);
                                                    }}
                                                    className="text-[10px] bg-indigo-100 hover:bg-indigo-200 text-indigo-800 px-2 py-0.5 rounded font-bold"
                                                >
                                                    1h (€ {(operator.hourlyRate || 0).toFixed(2)})
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const rate = operator.hourlyRate || 0;
                                                        const daySch = getScheduleForDate(operator, festivitaDialogState.date);
                                                        let contractH = daySch?.totalHours || 0;
                                                        if (contractH <= 0 && operator.workSchedule) {
                                                            const wh = Object.values(operator.workSchedule).map(s => s?.totalHours || 0).filter(h => h > 0);
                                                            contractH = wh.length > 0 ? wh[0] : 1;
                                                        }
                                                        if (contractH <= 0) contractH = 1;
                                                        setFestivitaDialogState(prev => prev ? ({
                                                            ...prev,
                                                            hours: contractH,
                                                            amount: (contractH * rate).toFixed(2)
                                                        }) : null);
                                                    }}
                                                    className="text-[10px] bg-emerald-100 hover:bg-emerald-200 text-emerald-800 px-2 py-0.5 rounded font-bold"
                                                >
                                                    Giornata Contratto
                                                </button>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div className="space-y-1">
                                                <Label className="text-xs font-semibold">Ore di riferimento</Label>
                                                <Input
                                                    type="number"
                                                    step="0.5"
                                                    min="0"
                                                    max="24"
                                                    value={festivitaDialogState.hours}
                                                    onChange={(e) => {
                                                        const newH = parseFloat(e.target.value) || 0;
                                                        const rate = operator.hourlyRate || 0;
                                                        setFestivitaDialogState(prev => prev ? ({
                                                            ...prev,
                                                            hours: newH,
                                                            amount: (newH * rate).toFixed(2)
                                                        }) : null);
                                                    }}
                                                    className="h-9 font-bold"
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <Label className="text-xs font-bold text-emerald-700 dark:text-emerald-400">Importo da Contabilizzare (€)</Label>
                                                <div className="relative">
                                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-emerald-700">€</span>
                                                    <Input
                                                        type="number"
                                                        step="0.01"
                                                        min="0"
                                                        value={festivitaDialogState.amount}
                                                        onChange={(e) => setFestivitaDialogState(prev => prev ? ({
                                                            ...prev,
                                                            amount: e.target.value
                                                        }) : null)}
                                                        className="h-9 pl-7 font-black text-emerald-700 dark:text-emerald-300 border-emerald-400"
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </>
                            )}

                            <div className="flex items-center justify-between p-3 rounded-xl border bg-indigo-50/50 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800">
                                <div className="space-y-0.5 pr-2">
                                    <Label htmlFor="festivita-show-op" className="text-xs font-bold cursor-pointer text-indigo-950 dark:text-indigo-200">
                                        Mostra sul riepilogo dell'operatore
                                    </Label>
                                    <p className="text-[11px] text-indigo-800/80 dark:text-indigo-300/80">
                                        {festivitaDialogState.showToOperator
                                            ? "Sull'app dell'operatore comparirà 'Festività Retribuita' (Approvato). Su WorkForce Hub apparirà solo 'Festività'."
                                            : "Nascosta sul riepilogo timbrature dell'operatore (resta solo nel calcolo contabile)."}
                                    </p>
                                </div>
                                <Switch
                                    id="festivita-show-op"
                                    checked={festivitaDialogState.showToOperator}
                                    onCheckedChange={(checked) => setFestivitaDialogState(prev => prev ? ({ ...prev, showToOperator: checked }) : null)}
                                />
                            </div>

                            <div className="space-y-1">
                                <Label className="text-xs font-semibold">Nota interna amministratore (opzionale)</Label>
                                <Input
                                    value={festivitaDialogState.reason}
                                    onChange={(e) => setFestivitaDialogState(prev => prev ? ({ ...prev, reason: e.target.value }) : null)}
                                    placeholder="Es. Festività Nazionale retribuita"
                                    className="h-9 text-xs"
                                />
                            </div>
                        </div>
                    )}

                    <ResponsiveDialogFooter className="flex-col sm:flex-row sm:justify-between gap-2 pt-2 border-t">
                        <div className="flex items-center gap-2">
                            {festivitaDialogState?.request?.id && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    onClick={() => {
                                        if (festivitaDialogState?.request?.id) {
                                            handleDeleteRequest(festivitaDialogState.request.id);
                                            setFestivitaDialogState(null);
                                        }
                                    }}
                                    className="text-destructive hover:bg-destructive/10 text-xs font-semibold"
                                >
                                    <Trash2 className="h-4 w-4 mr-1" /> Elimina Voce
                                </Button>
                            )}
                            <Button type="button" variant="outline" onClick={() => setFestivitaDialogState(null)}>
                                Annulla
                            </Button>
                        </div>
                        <div className="flex flex-col sm:flex-row items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                disabled={isSavingFestivita}
                                onClick={() => handleSaveFestivitaDialog(false)}
                                className="font-semibold w-full sm:w-auto"
                            >
                                {isSavingFestivita ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <CheckCircle className="h-4 w-4 mr-1.5 text-emerald-600" />}
                                Conferma Senza Notificare
                            </Button>
                            <Button
                                type="button"
                                disabled={isSavingFestivita}
                                onClick={() => handleSaveFestivitaDialog(true)}
                                className={cn(
                                    "font-bold text-white w-full sm:w-auto",
                                    festivitaDialogState?.isPaid
                                        ? "bg-emerald-600 hover:bg-emerald-700"
                                        : "bg-slate-700 hover:bg-slate-800"
                                )}
                            >
                                {isSavingFestivita ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Bell className="h-4 w-4 mr-1.5" />}
                                {festivitaDialogState?.isPaid
                                    ? `Approva e Invia Notifica (€ ${parseFloat(String(festivitaDialogState?.amount || '0').replace(',', '.')).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`
                                    : 'Conferma (0,00 €) e Notifica'}
                            </Button>
                        </div>
                    </ResponsiveDialogFooter>
                </ResponsiveDialogContent>
            </ResponsiveDialog>

        </div>
    );
}
