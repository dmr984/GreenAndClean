'use client';
import React, { useEffect, useState } from 'react';
import { collection, onSnapshot, doc, updateDoc, deleteDoc, addDoc, query, where, collectionGroup, Query, getDocs, Timestamp, deleteField, setDoc, writeBatch } from 'firebase/firestore';
import { format } from 'date-fns';
import { useFirestore, FirestorePermissionError, errorEmitter, useMemoFirebase } from '@/firebase';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Users, Loader2, PlusCircle, Pencil, Trash2, Copy, CheckCircle, XCircle, Bell, Smartphone, Lock, Search, ExternalLink } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { getCurrentYearMonth, syncMonthlyLeaveAccrual, roundLeaveValue, formatFerieHoursWithDays } from '@/lib/leave-balance';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useUser } from '@/hooks/use-user';
import { Badge } from '@/components/ui/badge';
import { useRouter } from 'next/navigation';
import { Separator } from '@/components/ui/separator';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { CustomTimePicker } from '@/components/ui/custom-time-picker';

type DayOfWeek = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';

type DailySchedule = {
    totalHours?: number;
    startTime?: string;
    endTime?: string;
    breakMinutes?: number;
};

type WorkSchedule = {
    [key in DayOfWeek]?: DailySchedule;
};

const dayLabels: Record<DayOfWeek, string> = {
    monday: 'Lunedì',
    tuesday: 'Martedì',
    wednesday: 'Mercoledì',
    thursday: 'Giovedì',
    friday: 'Venerdì',
    saturday: 'Sabato',
    sunday: 'Domenica',
};

const weekDays: DayOfWeek[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];


type Operator = {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    role: 'operator';
    requireGps?: boolean;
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
    notificationTokens?: string[];
    shiftRemindersEnabled?: boolean;
    useWorkScheduleReminders?: boolean;
    reminderAdvanceMinutes?: number;
    entryReminderTime?: string;
    exitReminderTime?: string;
    showInMonitor?: boolean;
    ferieBalance?: number;
    ferieMonthlyAccrual?: number;
    lastFerieAccrualMonth?: string;
    permessiBalance?: number;
    permessiMonthlyAccrual?: number;
    lastPermessiAccrualMonth?: string;
    rolBalance?: number;
    bancaOreBalance?: number;
    leaveBalancePeriod?: string;
};

export default function ManageOperatorsPage() {
    const { user, isLoading: isUserLoading } = useUser();
    const firestore = useFirestore();
    const router = useRouter();
    const { toast } = useToast();
    const [operators, setOperators] = useState<Operator[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [operatorToDelete, setOperatorToDelete] = useState<Operator | null>(null);
    const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
    const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
    const [selectedOperator, setSelectedOperator] = useState<Operator | null>(null);
    const [pendingCounts, setPendingCounts] = useState<Record<string, {shifts: number, leaves: number}>>({});

    
    // Form state
    const [newOperatorCode, setNewOperatorCode] = useState("");
    const [newFirstName, setNewFirstName] = useState("");
    const [newLastName, setNewLastName] = useState("");
    const [newRequireGps, setNewRequireGps] = useState(true);
    const [newWorkSchedule, setNewWorkSchedule] = useState<WorkSchedule>({});
    const [newOvertimeHalfHourTrigger, setNewOvertimeHalfHourTrigger] = useState<number | string>(25);
    const [newOvertimeHourTrigger, setNewOvertimeHourTrigger] = useState<number | string>(45);
    const [newSalaryType, setNewSalaryType] = useState<'hourly' | 'fixed'>('hourly');
    const [newHourlyRate, setNewHourlyRate] = useState<number | string>('');
    const [newOvertimeRate, setNewOvertimeRate] = useState<number | string>('');
    const [newFixedSalary, setNewFixedSalary] = useState<number | string>('');
    const [newSickLeaveRate, setNewSickLeaveRate] = useState<number | string>('');
    const [newEntryTolerance, setNewEntryTolerance] = useState<number | string>(15);
    const [newOrdinaryHalfHourTrigger, setNewOrdinaryHalfHourTrigger] = useState<number | string>(25);
    const [newOrdinaryHourTrigger, setNewOrdinaryHourTrigger] = useState<number | string>(45);
    const [newScheduleType, setNewScheduleType] = useState<'daily' | 'weekly' | 'monthly'>('daily');
    const [newWeeklyContractualHours, setNewWeeklyContractualHours] = useState<number | string>('');
    const [newMonthlyContractualHours, setNewMonthlyContractualHours] = useState<number | string>('');
    const [newEmploymentStartDate, setNewEmploymentStartDate] = useState<string>('');
    const [newShiftRemindersEnabled, setNewShiftRemindersEnabled] = useState(false);
    const [newUseWorkScheduleReminders, setNewUseWorkScheduleReminders] = useState(true);
    const [newReminderAdvanceMinutes, setNewReminderAdvanceMinutes] = useState<number | string>(10);
    const [newEntryReminderTime, setNewEntryReminderTime] = useState('');
    const [newExitReminderTime, setNewExitReminderTime] = useState('');
    const [newShowInMonitor, setNewShowInMonitor] = useState<boolean>(true);
    const [newFerieBalance, setNewFerieBalance] = useState<number | string>('0');
    const [newFerieMonthlyAccrual, setNewFerieMonthlyAccrual] = useState<number | string>('0');
    const [newPermessiBalance, setNewPermessiBalance] = useState<number | string>('0');
    const [newPermessiMonthlyAccrual, setNewPermessiMonthlyAccrual] = useState<number | string>('0');
    const [newRolBalance, setNewRolBalance] = useState<number | string>('0');
    const [newBancaOreBalance, setNewBancaOreBalance] = useState<number | string>('0');

    const [editingOperatorCode, setEditingOperatorCode] = useState("");
    const [editingFirstName, setEditingFirstName] = useState("");
    const [editingLastName, setEditingLastName] = useState("");
    const [editingRequireGps, setEditingRequireGps] = useState(true);
    const [editingWorkSchedule, setEditingWorkSchedule] = useState<WorkSchedule>({});
    const [editingOvertimeHalfHourTrigger, setEditingOvertimeHalfHourTrigger] = useState<number | string>('');
    const [editingOvertimeHourTrigger, setEditingOvertimeHourTrigger] = useState<number | string>('');
    const [editingSalaryType, setEditingSalaryType] = useState<'hourly' | 'fixed'>('hourly');
    const [editingHourlyRate, setEditingHourlyRate] = useState<number | string>('');
    const [editingOvertimeRate, setEditingOvertimeRate] = useState<number | string>('');
    const [editingFixedSalary, setEditingFixedSalary] = useState<number | string>('');
    const [editingSickLeaveRate, setEditingSickLeaveRate] = useState<number | string>('');
    const [editingEntryTolerance, setEditingEntryTolerance] = useState<number | string>(15);
    const [editingOrdinaryHalfHourTrigger, setEditingOrdinaryHalfHourTrigger] = useState<number | string>('');
    const [editingOrdinaryHourTrigger, setEditingOrdinaryHourTrigger] = useState<number | string>('');
    const [editingScheduleType, setEditingScheduleType] = useState<'daily' | 'weekly' | 'monthly'>('daily');
    const [editingWeeklyContractualHours, setEditingWeeklyContractualHours] = useState<number | string>('');
    const [editingMonthlyContractualHours, setEditingMonthlyContractualHours] = useState<number | string>('');
    const [editingEmploymentStartDate, setEditingEmploymentStartDate] = useState<string>('');
    const [editingShiftRemindersEnabled, setEditingShiftRemindersEnabled] = useState(false);
    const [editingUseWorkScheduleReminders, setEditingUseWorkScheduleReminders] = useState(true);
    const [editingReminderAdvanceMinutes, setEditingReminderAdvanceMinutes] = useState<number | string>(10);
    const [editingEntryReminderTime, setEditingEntryReminderTime] = useState('');
    const [editingExitReminderTime, setEditingExitReminderTime] = useState('');
    const [editingShowInMonitor, setEditingShowInMonitor] = useState<boolean>(true);
    const [editingFerieBalance, setEditingFerieBalance] = useState<number | string>('0');
    const [editingFerieMonthlyAccrual, setEditingFerieMonthlyAccrual] = useState<number | string>('0');
    const [editingPermessiBalance, setEditingPermessiBalance] = useState<number | string>('0');
    const [editingPermessiMonthlyAccrual, setEditingPermessiMonthlyAccrual] = useState<number | string>('0');
    const [editingRolBalance, setEditingRolBalance] = useState<number | string>('0');
    const [editingBancaOreBalance, setEditingBancaOreBalance] = useState<number | string>('0');

    // Impostazioni WorkForce Monitor (App Titolare)
    const [isMonitorSettingsOpen, setIsMonitorSettingsOpen] = useState(false);
    const [monitorPin, setMonitorPin] = useState('1234');
    const [isSavingMonitorPin, setIsSavingMonitorPin] = useState(false);
    const [monitorSearch, setMonitorSearch] = useState('');

    useEffect(() => {
        if (!firestore) return;
        const unsub = onSnapshot(doc(firestore, 'settings', 'monitor'), (snap) => {
            if (snap.exists() && snap.data()?.bossPin) {
                setMonitorPin(String(snap.data().bossPin));
            }
        });
        return () => unsub();
    }, [firestore]);

    const handleSaveMonitorPin = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!firestore) return;
        const cleanPin = monitorPin.trim();
        if (!cleanPin) {
            toast({ title: 'Errore', description: 'Inserisci un PIN valido.', variant: 'destructive' });
            return;
        }
        setIsSavingMonitorPin(true);
        try {
            await setDoc(doc(firestore, 'settings', 'monitor'), {
                bossPin: cleanPin,
                updatedAt: Timestamp.now()
            }, { merge: true });
            toast({ title: 'PIN Aggiornato', description: 'PIN di accesso titolare salvato con successo!' });
        } catch (err) {
            console.error(err);
            toast({ title: 'Errore', description: 'Impossibile aggiornare il PIN.', variant: 'destructive' });
        } finally {
            setIsSavingMonitorPin(false);
        }
    };

    const handleToggleAllMonitor = async (show: boolean) => {
        if (!firestore || operators.length === 0) return;
        try {
            const batch = writeBatch(firestore);
            operators.forEach(op => {
                batch.update(doc(firestore, 'app-users', op.id), { showInMonitor: show });
            });
            await batch.commit();
            toast({
                title: show ? 'Tutti Visibili' : 'Tutti Nascosti',
                description: show ? 'Tutti gli operatori saranno mostrati in WorkForce Monitor.' : 'Tutti gli operatori sono stati nascosti dal Monitor.'
            });
        } catch (err) {
            toast({ title: 'Errore', description: 'Impossibile aggiornare la visibilità degli operatori.', variant: 'destructive' });
        }
    };


    const operatorsQuery = useMemoFirebase(() => {
        if (!firestore || !user || user.role !== 'admin') return null;
        return query(collection(firestore, 'app-users'), where('role', '==', 'operator'));
    }, [firestore, user]);

    useEffect(() => {
        if (!operatorsQuery || !firestore) {
            if (!isUserLoading && user?.role === 'admin') {
                 setIsLoading(false);
            }
            return;
        }

        const unsubscribeOperators = onSnapshot(operatorsQuery, (snapshot) => {
            const usersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Operator[];
            usersData.sort((a,b) => a.username.localeCompare(b.username, undefined, { numeric: true }));
            setOperators(usersData);
            setIsLoading(false);

            // For each operator, set up a listener for pending items
            usersData.forEach(op => {
                const shiftsQuery = query(collection(firestore, `app-users/${op.id}/timbrature`), where('status', '==', 'sospesa'));
                const leavesQuery = query(collection(firestore, `app-users/${op.id}/requests`), where('status', '==', 'in_attesa'));
                
                onSnapshot(shiftsQuery, (shiftSnapshot) => {
                    const pendingDays = new Set(shiftSnapshot.docs.map(d => d.data().timestamp.toDate().toDateString()));
                    setPendingCounts(prev => ({
                        ...prev,
                        [op.id]: { ...(prev[op.id] || {shifts:0, leaves: 0}), shifts: pendingDays.size }
                    }));
                });

                onSnapshot(leavesQuery, (leaveSnapshot) => {
                     const todayStart = new Date();
                     todayStart.setHours(0, 0, 0, 0);
                     const validLeaves = leaveSnapshot.docs.filter(d => {
                         const data = d.data() as any;
                         const reqDate = data.startDate?.toDate ? new Date(data.startDate.toDate()) : null;
                         if (reqDate) reqDate.setHours(0, 0, 0, 0);
                         if ((data.type === 'festivita' || d.id.startsWith('festivita_')) && reqDate && reqDate >= todayStart) return false;
                         if (d.id.startsWith('assenza_') && reqDate && reqDate >= todayStart) return false;
                         return true;
                     }).length;
                     setPendingCounts(prev => ({
                        ...prev,
                        [op.id]: { ...(prev[op.id] || {shifts:0, leaves: 0}), leaves: validLeaves }
                    }));
                });
            });

        }, (error) => {
            if (error.code === 'permission-denied') {
                const contextualError = new FirestorePermissionError({ operation: 'list', path: 'app-users' });
                errorEmitter.emit('permission-error', contextualError);
            } else {
                 console.error("Error fetching operators:", error);
                 toast({ title: "Errore", description: "Impossibile caricare gli operatori.", variant: "destructive" });
            }
            setIsLoading(false);
        });
        
        return () => {
            unsubscribeOperators();
        };
    }, [operatorsQuery, toast, firestore, user, isUserLoading]);
    
    const handleWorkScheduleChange = (
      setter: React.Dispatch<React.SetStateAction<WorkSchedule>>,
      day: DayOfWeek,
      field: keyof DailySchedule,
      value: string | number
    ) => {
        setter(prev => {
            const daySchedule = { ...(prev[day] || {}) };
            
            if (field === 'totalHours' || field === 'breakMinutes') {
                daySchedule[field] = value ? parseFloat(String(value)) : undefined;
            } else {
                (daySchedule as any)[field] = value || undefined;
            }

            return { ...prev, [day]: daySchedule };
        });
    };

    const handleCopyFromPreviousDay = (
        setter: React.Dispatch<React.SetStateAction<WorkSchedule>>,
        day: DayOfWeek
    ) => {
        const previousDayIndex = weekDays.indexOf(day) - 1;
        if (previousDayIndex < 0) return;

        const previousDayKey = weekDays[previousDayIndex];

        setter(prev => {
            const previousDaySchedule = prev[previousDayKey] || {};
            return {
                ...prev,
                [day]: { ...previousDaySchedule }
            };
        });
        toast({ title: 'Copiato!', description: `Orario di ${dayLabels[day]} impostato come quello di ${dayLabels[previousDayKey]}.`, duration: 2000 });
    };

    const handleFormSubmit = async (
        e: React.FormEvent,
        action: 'add' | 'edit'
    ) => {
        e.preventDefault();

        const operatorCode = action === 'add' ? newOperatorCode : editingOperatorCode;
        const firstName = action === 'add' ? newFirstName : editingFirstName;
        const lastName = action === 'add' ? newLastName : editingLastName;
        const requireGps = action === 'add' ? newRequireGps : editingRequireGps;
        const workSchedule = action === 'add' ? newWorkSchedule : editingWorkSchedule;
        const overtimeHalfHourTrigger = action === 'add' ? newOvertimeHalfHourTrigger : editingOvertimeHalfHourTrigger;
        const overtimeHourTrigger = action === 'add' ? newOvertimeHourTrigger : editingOvertimeHourTrigger;
        const salaryType = action === 'add' ? newSalaryType : editingSalaryType;
        const hourlyRate = action === 'add' ? newHourlyRate : editingHourlyRate;
        const overtimeRate = action === 'add' ? newOvertimeRate : editingOvertimeRate;
        const fixedSalary = action === 'add' ? newFixedSalary : editingFixedSalary;
        const sickLeaveRate = action === 'add' ? newSickLeaveRate : editingSickLeaveRate;
        
        const entryTolerance = action === 'add' ? newEntryTolerance : editingEntryTolerance;
        const ordinaryHalfHourTrigger = action === 'add' ? newOrdinaryHalfHourTrigger : editingOrdinaryHalfHourTrigger;
        const ordinaryHourTrigger = action === 'add' ? newOrdinaryHourTrigger : editingOrdinaryHourTrigger;
        const scheduleType = action === 'add' ? newScheduleType : editingScheduleType;
        const weeklyContractualHours = action === 'add' ? newWeeklyContractualHours : editingWeeklyContractualHours;
        const monthlyContractualHours = action === 'add' ? newMonthlyContractualHours : editingMonthlyContractualHours;
        const employmentStartDateStr = action === 'add' ? newEmploymentStartDate : editingEmploymentStartDate;
        const shiftRemindersEnabled = action === 'add' ? newShiftRemindersEnabled : editingShiftRemindersEnabled;
        const useWorkScheduleReminders = action === 'add' ? newUseWorkScheduleReminders : editingUseWorkScheduleReminders;
        const reminderAdvanceMinutes = action === 'add' ? newReminderAdvanceMinutes : editingReminderAdvanceMinutes;
        const entryReminderTime = action === 'add' ? newEntryReminderTime : editingEntryReminderTime;
        const exitReminderTime = action === 'add' ? newExitReminderTime : editingExitReminderTime;
        const ferieBalanceVal = parseFloat(String(action === 'add' ? newFerieBalance : editingFerieBalance).replace(',', '.')) || 0;
        const ferieAccrualVal = parseFloat(String(action === 'add' ? newFerieMonthlyAccrual : editingFerieMonthlyAccrual).replace(',', '.')) || 0;
        const permessiBalanceVal = parseFloat(String(action === 'add' ? newPermessiBalance : editingPermessiBalance).replace(',', '.')) || 0;
        const permessiAccrualVal = parseFloat(String(action === 'add' ? newPermessiMonthlyAccrual : editingPermessiMonthlyAccrual).replace(',', '.')) || 0;
        const rolBalanceVal = parseFloat(String(action === 'add' ? newRolBalance : editingRolBalance).replace(',', '.')) || 0;
        const bancaOreBalanceVal = parseFloat(String(action === 'add' ? newBancaOreBalance : editingBancaOreBalance).replace(',', '.')) || 0;
        const currentYM = getCurrentYearMonth();

        if (!firestore || !firstName.trim() || !lastName.trim() || !operatorCode.trim()) {
            toast({
                title: "Campi Mancanti",
                description: "Codice operatore, nome e cognome sono obbligatori.",
                variant: "destructive",
            });
            return;
        }

        // Check for unique operator code
        const usersRef = collection(firestore, 'app-users');
        const q = query(usersRef, where("username", "==", operatorCode.trim()));
        const querySnapshot = await getDocs(q);
        
        if (!querySnapshot.empty && (action === 'add' || querySnapshot.docs[0].id !== selectedOperator?.id)) {
             toast({
                title: "Codice Esistente",
                description: "Questo codice operatore è già in uso. Scegline un altro.",
                variant: "destructive",
            });
            return;
        }
        
        const finalWorkSchedule: WorkSchedule = {};
        for (const day of weekDays) {
            const daySchedule = workSchedule[day];
            if (daySchedule && (daySchedule.totalHours || daySchedule.startTime)) {
                const newDaySchedule: DailySchedule = {};
                if (daySchedule.totalHours) newDaySchedule.totalHours = parseFloat(String(daySchedule.totalHours));
                if (daySchedule.startTime) newDaySchedule.startTime = daySchedule.startTime;
                if (daySchedule.breakMinutes) newDaySchedule.breakMinutes = parseFloat(String(daySchedule.breakMinutes));
                if (Object.keys(newDaySchedule).length > 0) {
                    finalWorkSchedule[day] = newDaySchedule;
                }
            }
        }
        
        let parsedEmploymentStartDate: Timestamp | undefined = undefined;
        if (employmentStartDateStr && employmentStartDateStr.trim()) {
            try {
                const [y, m, d] = employmentStartDateStr.split('-').map(Number);
                const dateObj = new Date(y, m - 1, d, 0, 0, 0, 0);
                if (!isNaN(dateObj.getTime())) {
                    parsedEmploymentStartDate = Timestamp.fromDate(dateObj);
                }
            } catch (err) {
                console.error("Error parsing employment start date:", err);
            }
        }

        const operatorData: any = {
            username: operatorCode.trim(),
            role: 'operator' as const,
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            requireGps,
            workSchedule: finalWorkSchedule,
            entryTolerance: entryTolerance ? parseFloat(String(entryTolerance).replace(',', '.')) : undefined,
            ordinaryHalfHourTrigger: ordinaryHalfHourTrigger ? parseFloat(String(ordinaryHalfHourTrigger).replace(',', '.')) : undefined,
            ordinaryHourTrigger: ordinaryHourTrigger ? parseFloat(String(ordinaryHourTrigger).replace(',', '.')) : undefined,
            scheduleType,
            weeklyContractualHours: scheduleType === 'weekly' ? parseFloat(String(weeklyContractualHours).replace(',', '.')) || 0 : undefined,
            monthlyContractualHours: scheduleType === 'monthly' ? parseFloat(String(monthlyContractualHours).replace(',', '.')) || 0 : undefined,
            overtimeHalfHourTrigger: overtimeHalfHourTrigger ? parseFloat(String(overtimeHalfHourTrigger).replace(',', '.')) : undefined,
            overtimeHourTrigger: overtimeHourTrigger ? parseFloat(String(overtimeHourTrigger).replace(',', '.')) : undefined,
            salaryType,
            hourlyRate: salaryType === 'hourly' ? parseFloat(String(hourlyRate).replace(',', '.')) || 0 : 0,
            overtimeRate: parseFloat(String(overtimeRate).replace(',', '.')) || 0,
            fixedSalary: salaryType === 'fixed' ? parseFloat(String(fixedSalary).replace(',', '.')) || 0 : 0,
            sickLeaveRate: parseFloat(String(sickLeaveRate).replace(',', '.')) || 0,
            shiftRemindersEnabled: !!shiftRemindersEnabled,
            useWorkScheduleReminders: !!useWorkScheduleReminders,
            reminderAdvanceMinutes: typeof reminderAdvanceMinutes === 'number' ? reminderAdvanceMinutes : parseInt(String(reminderAdvanceMinutes)) || 10,
            entryReminderTime: entryReminderTime || '',
            exitReminderTime: exitReminderTime || '',
            showInMonitor: action === 'add' ? newShowInMonitor : editingShowInMonitor,
            ferieBalance: roundLeaveValue(ferieBalanceVal),
            ferieMonthlyAccrual: roundLeaveValue(ferieAccrualVal),
            permessiBalance: roundLeaveValue(permessiBalanceVal),
            permessiMonthlyAccrual: roundLeaveValue(permessiAccrualVal),
            rolBalance: roundLeaveValue(rolBalanceVal),
            bancaOreBalance: roundLeaveValue(bancaOreBalanceVal),
            lastFerieAccrualMonth: ferieAccrualVal > 0
                ? ((action === 'edit' && selectedOperator?.lastFerieAccrualMonth) ? selectedOperator.lastFerieAccrualMonth : currentYM)
                : (action === 'edit' ? selectedOperator?.lastFerieAccrualMonth : undefined),
            lastPermessiAccrualMonth: permessiAccrualVal > 0
                ? ((action === 'edit' && selectedOperator?.lastPermessiAccrualMonth) ? selectedOperator.lastPermessiAccrualMonth : currentYM)
                : (action === 'edit' ? selectedOperator?.lastPermessiAccrualMonth : undefined),
        };

        if (parsedEmploymentStartDate) {
            operatorData.employmentStartDate = parsedEmploymentStartDate;
        } else if (action === 'edit' && selectedOperator?.employmentStartDate && (!employmentStartDateStr || !employmentStartDateStr.trim())) {
            operatorData.employmentStartDate = deleteField();
        }

        const cleanedData = Object.fromEntries(
            Object.entries(operatorData).filter(([_, v]) => v !== undefined)
        );

        if (action === 'add') {
             addDoc(collection(firestore, 'app-users'), cleanedData)
              .then(() => {

                toast({ title: "Successo", description: `Operatore con codice "${operatorCode}" aggiunto.` });
                setIsAddDialogOpen(false);
                // Reset form fields
                setNewOperatorCode("");
                setNewFirstName("");
                setNewLastName("");
                setNewRequireGps(true);
                setNewShowInMonitor(true);
                setNewWorkSchedule({});
                setNewOvertimeHalfHourTrigger(25);
                setNewOvertimeHourTrigger(45);
                setNewSalaryType('hourly');
                setNewHourlyRate('');
                setNewOvertimeRate('');
                setNewFixedSalary('');
                setNewSickLeaveRate('');
                setNewEntryTolerance(15);
                setNewOrdinaryHalfHourTrigger(25);
                setNewOrdinaryHourTrigger(45);
                setNewScheduleType('daily');
                setNewWeeklyContractualHours('');
                setNewMonthlyContractualHours('');
                setNewEmploymentStartDate('');
                setNewFerieBalance('0');
                setNewFerieMonthlyAccrual('0');
                setNewPermessiBalance('0');
                setNewPermessiMonthlyAccrual('0');
                setNewRolBalance('0');
                setNewBancaOreBalance('0');
              }).catch((error: any) => {
                if (error.code === 'permission-denied') {
                     errorEmitter.emit('permission-error', new FirestorePermissionError({ operation: 'create', path: 'app-users', requestResourceData: operatorData }));
                } else {
                     toast({ title: "Errore", description: "Impossibile aggiungere l'operatore.", variant: "destructive" });
                }
            });
        } else if (action === 'edit' && selectedOperator) {
            const operatorRef = doc(firestore, 'app-users', selectedOperator.id);
            const isCodeChanged = cleanedData.username && cleanedData.username !== selectedOperator.username;
            updateDoc(operatorRef, cleanedData as any)
            .then(() => {
                if (isCodeChanged) {
                    toast({
                        title: "Codice Operatore Modificato",
                        description: `Codice aggiornato a "${cleanedData.username}". L'operatore verrà disconnesso automaticamente e dovrà accedere con il nuovo codice.`
                    });
                } else {
                    toast({ title: "Successo", description: "Dati operatore aggiornati." });
                }
                setIsEditDialogOpen(false);
                setSelectedOperator(null);
            }).catch((error: any) => {
                if (error.code === 'permission-denied') {
                    errorEmitter.emit('permission-error', new FirestorePermissionError({ operation: 'update', path: operatorRef.path, requestResourceData: operatorData }));
                } else {
                     toast({ title: "Errore", description: "Impossibile aggiornare l'operatore.", variant: "destructive" });
                }
            });
        }
    };


    const handleDeleteOperator = async () => {
        if (!firestore || !operatorToDelete) return;

        const operatorRef = doc(firestore, 'app-users', operatorToDelete.id);
        deleteDoc(operatorRef)
            .then(() => {
                toast({
                    title: "Successo",
                    description: `Operatore "${operatorToDelete.firstName} ${operatorToDelete.lastName}" eliminato.`
                });
            }).catch((error: any) => {
                if (error.code === 'permission-denied') {
                    const contextualError = new FirestorePermissionError({
                        operation: 'delete',
                        path: operatorRef.path,
                    });
                    errorEmitter.emit('permission-error', contextualError);
                } else {
                     toast({
                        title: "Errore",
                        description: "Impossibile eliminare l'operatore.",
                        variant: "destructive",
                    });
                }
            }).finally(() => {
                setOperatorToDelete(null);
            });
    };

    const formatWorkSchedule = (operator: Operator) => {
        if (operator.scheduleType === 'weekly') {
            return `Monte Ore: ${operator.weeklyContractualHours || 0}h / sett.`;
        }
        if (operator.scheduleType === 'monthly') {
            return `Monte Ore: ${operator.monthlyContractualHours || 0}h / mese`;
        }
        const schedule = operator.workSchedule;
        if (!schedule || Object.keys(schedule).length === 0) return 'N/D';
        const dayMapping: Record<DayOfWeek, string> = { monday: 'Lun', tuesday: 'Mar', wednesday: 'Mer', thursday: 'Gio', friday: 'Ven', saturday: 'Sab', sunday: 'Dom' };
        
        return weekDays
            .filter(day => schedule[day] && (schedule[day]?.totalHours || 0) > 0)
            .map(day => {
                const s = schedule[day];
                let display = `${dayMapping[day]}: ${s?.totalHours}h`;
                if(s?.startTime) {
                    display += ` (${s.startTime})`
                }
                return display;
            })
            .join(' | ') || 'N/D';
    };
    
    if (isUserLoading) {
        return <div className="flex items-center justify-center h-full"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
    }
    
    if (!user || user.role !== 'admin') {
         return <div className="flex items-center justify-center h-full"><p className="text-muted-foreground">Accesso Negato.</p></div>;
    }

    const renderReminderFields = (
        prefix: 'new' | 'edit',
        enabled: boolean,
        setEnabled: (val: boolean) => void,
        useSchedule: boolean,
        setUseSchedule: (val: boolean) => void,
        advanceMinutes: number | string,
        setAdvanceMinutes: (val: number | string) => void,
        entryTime: string,
        setEntryTime: (val: string) => void,
        exitTime: string,
        setExitTime: (val: string) => void
    ) => (
        <div className="border rounded-lg p-4 bg-muted/20 space-y-3">
            <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                    <Label htmlFor={`${prefix}-reminders-enabled`} className="font-semibold text-sm cursor-pointer flex items-center gap-2">
                        <Bell className="h-4 w-4 text-primary" />
                        Promemoria Notifiche Turno (Entrata / Uscita)
                    </Label>
                    <p className="text-xs text-muted-foreground">
                        Invia una notifica sul telefono dell'operatore per ricordargli di timbrare.
                    </p>
                </div>
                <Switch 
                    id={`${prefix}-reminders-enabled`}
                    checked={enabled}
                    onCheckedChange={setEnabled}
                />
            </div>

            {enabled && (
                <div className="pt-2 border-t space-y-3">
                    <div className="flex flex-col sm:flex-row gap-4 pt-1">
                        <label className="flex items-center space-x-2 text-xs font-medium cursor-pointer">
                            <input 
                                type="radio" 
                                name={`${prefix}-reminder-mode`}
                                checked={useSchedule}
                                onChange={() => setUseSchedule(true)}
                                className="h-4 w-4 text-primary accent-primary"
                            />
                            <span>Basato su orario turno di lavoro</span>
                        </label>
                        <label className="flex items-center space-x-2 text-xs font-medium cursor-pointer">
                            <input 
                                type="radio" 
                                name={`${prefix}-reminder-mode`}
                                checked={!useSchedule}
                                onChange={() => setUseSchedule(false)}
                                className="h-4 w-4 text-primary accent-primary"
                            />
                            <span>Orari fissi personalizzati</span>
                        </label>
                    </div>

                    {useSchedule ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                            <div>
                                <Label htmlFor={`${prefix}-advance`} className="text-xs text-muted-foreground">
                                    Promemoria Entrata: anticipo
                                </Label>
                                <div className="flex items-center gap-2 mt-1">
                                    <Input 
                                        id={`${prefix}-advance`}
                                        type="number"
                                        min={0}
                                        max={60}
                                        value={advanceMinutes}
                                        onChange={(e) => setAdvanceMinutes(e.target.value)}
                                        className="h-8 text-xs w-24"
                                    />
                                    <span className="text-xs text-muted-foreground">minuti prima del turno</span>
                                </div>
                            </div>
                            <div>
                                <Label className="text-xs text-muted-foreground">Promemoria Uscita</Label>
                                <p className="text-xs text-muted-foreground mt-2">
                                    All'orario di fine turno programmato (se non ha ancora timbrato l'uscita).
                                </p>
                            </div>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                            <div>
                                <Label htmlFor={`${prefix}-entry-time`} className="text-xs text-muted-foreground">
                                    Orario Notifica Entrata
                                </Label>
                                <CustomTimePicker 
                                    id={`${prefix}-entry-time`}
                                    label="Orario Notifica Entrata"
                                    value={entryTime}
                                    onChange={setEntryTime}
                                    className="h-9 text-xs mt-1"
                                />
                            </div>
                            <div>
                                <Label htmlFor={`${prefix}-exit-time`} className="text-xs text-muted-foreground">
                                    Orario Notifica Uscita
                                </Label>
                                <CustomTimePicker 
                                    id={`${prefix}-exit-time`}
                                    label="Orario Notifica Uscita"
                                    value={exitTime}
                                    onChange={setExitTime}
                                    className="h-9 text-xs mt-1"
                                />
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );

    const renderWorkScheduleFields = (
        schedule: WorkSchedule,
        handler: (day: DayOfWeek, field: keyof DailySchedule, value: string | number) => void,
        copyHandler: (day: DayOfWeek) => void,
        prefix: string
    ) => (
        <div className="space-y-4">
            {weekDays.map((day, index) => (
                <div key={`${prefix}-${day}`}>
                    <div className="flex items-center gap-2 mb-1">
                        <Label className="font-semibold">{dayLabels[day]}</Label>
                        {index > 0 && (
                             <Button type="button" variant="outline" size="sm" onClick={() => copyHandler(day)} className="h-6 px-2">
                                <Copy className="h-3 w-3 mr-1"/>
                                Copia dal precedente
                            </Button>
                        )}
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-3 items-center gap-4 p-3 border rounded-md">
                        <div className="space-y-1">
                            <Label htmlFor={`${prefix}-${day}-hours`}>Ore Totali</Label>
                            <Input 
                                id={`${prefix}-${day}-hours`}
                                type="number"
                                placeholder="Es: 8"
                                value={schedule[day]?.totalHours || ''}
                                onChange={(e) => handler(day, 'totalHours', e.target.value)}
                                min="0"
                                step="any"
                            />
                        </div>
                         <div className="space-y-1">
                            <Label htmlFor={`${prefix}-${day}-start`}>Orario Inizio (Opz.)</Label>
                            <Input 
                                id={`${prefix}-${day}-start`}
                                type="time"
                                value={schedule[day]?.startTime || ''}
                                onChange={(e) => handler(day, 'startTime', e.target.value)}
                            />
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor={`${prefix}-${day}-break`}>Minuti Pausa (Opz.)</Label>
                            <Input
                                id={`${prefix}-${day}-break`}
                                type="number"
                                placeholder="Es: 60"
                                value={schedule[day]?.breakMinutes || ''}
                                onChange={(e) => handler(day, 'breakMinutes', e.target.value)}
                                min="0"
                                step="any"
                            />
                        </div>
                    </div>
                </div>
            ))}
        </div>
    );

    const renderSalaryFields = (
      type: 'new' | 'edit',
      salaryType: 'hourly' | 'fixed',
      setSalaryType: (val: 'hourly' | 'fixed') => void,
      hourlyRate: string | number,
      setHourlyRate: (val: string | number) => void,
      overtimeRate: string | number,
      setOvertimeRate: (val: string | number) => void,
      fixedSalary: string | number,
      setFixedSalary: (val: string | number) => void,
      sickLeaveRate: string | number,
      setSickLeaveRate: (val: string | number) => void,
      overtimeHalfHourTrigger: string | number,
      setOvertimeHalfHourTrigger: (val: string | number) => void,
      overtimeHourTrigger: string | number,
      setOvertimeHourTrigger: (val: string | number) => void,
      entryTolerance: string | number,
      setEntryTolerance: (val: string | number) => void,
      ordinaryHalfHourTrigger: string | number,
      setOrdinaryHalfHourTrigger: (val: string | number) => void,
      ordinaryHourTrigger: string | number,
      setOrdinaryHourTrigger: (val: string | number) => void,
      scheduleType: 'daily' | 'weekly' | 'monthly',
      setScheduleType: (val: 'daily' | 'weekly' | 'monthly') => void,
      weeklyContractualHours: string | number,
      setWeeklyContractualHours: (val: string | number) => void,
      monthlyContractualHours: string | number,
      setMonthlyContractualHours: (val: string | number) => void
    ) => (
      <>
        <div className='md:col-span-3'>
          <Label htmlFor={`${type}-salaryType`}>Tipo di Contratto</Label>
          <Select value={salaryType} onValueChange={v => setSalaryType(v as 'hourly' | 'fixed')}>
            <SelectTrigger id={`${type}-salaryType`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="hourly">Orario</SelectItem>
              <SelectItem value="fixed">Fisso Mensile</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {salaryType === 'hourly' ? (
          <>
            <div>
              <Label htmlFor={`${type}-hourlyRate`}>Tariffa Oraria (€)</Label>
              <Input id={`${type}-hourlyRate`} type="number" value={hourlyRate} onChange={(e) => setHourlyRate(e.target.value)} min="0" step="any" placeholder="Es: 8.50" />
            </div>
             <div>
                <Label htmlFor={`${type}-sickLeaveRate`}>Tariffa Malattia (€/h)</Label>
                <Input id={`${type}-sickLeaveRate`} type="number" value={sickLeaveRate} onChange={(e) => setSickLeaveRate(e.target.value)} min="0" step="any" placeholder="Es: 7.00" />
             </div>
          </>
        ) : (
          <div className="md:col-span-3">
            <Label htmlFor={`${type}-fixedSalary`}>Importo Fisso Mensile (€)</Label>
            <Input id={`${type}-fixedSalary`} type="number" value={fixedSalary} onChange={(e) => setFixedSalary(e.target.value)} min="0" step="any" placeholder="Es: 1500.00" />
          </div>
        )}
        
        <div className='md:col-span-3 mt-4 mb-2'>
            <h4 className="font-semibold text-lg">Informazioni Contrattuali</h4>
        </div>
        <div className='md:col-span-1'>
            <Label htmlFor={`${type}-employmentStartDate`}>Data Assunzione</Label>
            <Input 
                id={`${type}-employmentStartDate`} 
                type="date" 
                value={type === 'new' ? newEmploymentStartDate : editingEmploymentStartDate} 
                onChange={(e) => type === 'new' ? setNewEmploymentStartDate(e.target.value) : setEditingEmploymentStartDate(e.target.value)} 
            />
        </div>

        <div>
            <Label htmlFor={`${type}-overtimeRate`}>Tariffa Straordinari (€/h)</Label>
            <Input id={`${type}-overtimeRate`} type="number" value={overtimeRate} onChange={(e) => setOvertimeRate(e.target.value)} min="0" step="any" placeholder="Es: 10.00" />
        </div>
        <div className='md:col-span-3 mt-4 mb-2'>
            <h4 className="font-semibold text-lg">Regole Straordinari (Default 25/45)</h4>
        </div>
        <div>
          <Label htmlFor={`${type}-halfHourTrigger`}>Scatto Strat. Mezz'ora (min)</Label>
          <Input id={`${type}-halfHourTrigger`} type="number" value={overtimeHalfHourTrigger} onChange={(e) => setOvertimeHalfHourTrigger(e.target.value)} min="0" max="60" step="any" placeholder="Es: 25" />
        </div>
        <div>
          <Label htmlFor={`${type}-hourTrigger`}>Scatto Strat. Ora (min)</Label>
          <Input id={`${type}-hourTrigger`} type="number" value={overtimeHourTrigger} onChange={(e) => setOvertimeHourTrigger(e.target.value)} min="0" max="60" step="any" placeholder="Es: 45" />
        </div>

        <div className='md:col-span-3 mt-4 mb-2'>
            <h4 className="font-semibold text-lg">Regole Ore Ordinarie (Opzionale)</h4>
        </div>
        <div>
          <Label htmlFor={`${type}-entryTolerance`}>Tolleranza Entrata (min)</Label>
          <Input id={`${type}-entryTolerance`} type="number" value={entryTolerance} onChange={(e) => setEntryTolerance(e.target.value)} min="0" max="60" step="any" placeholder="Es: 15" />
        </div>
        <div>
          <Label htmlFor={`${type}-ordHalfTrigger`}>Scatto Ord. Mezz'ora (min)</Label>
          <Input id={`${type}-ordHalfTrigger`} type="number" value={ordinaryHalfHourTrigger} onChange={(e) => setOrdinaryHalfHourTrigger(e.target.value)} min="0" max="60" step="any" placeholder="Es: 25" />
        </div>
        <div>
          <Label htmlFor={`${type}-ordHourTrigger`}>Scatto Ord. Ora (min)</Label>
          <Input id={`${type}-ordHourTrigger`} type="number" value={ordinaryHourTrigger} onChange={(e) => setOrdinaryHourTrigger(e.target.value)} min="0" max="60" step="any" placeholder="Es: 45" />
        </div>

        <div className='md:col-span-3 mt-4 mb-2'>
            <h4 className="font-semibold text-lg">Tipo di Pianificazione (Monte Ore)</h4>
        </div>
        <div className='md:col-span-1'>
          <Label htmlFor={`${type}-scheduleType`}>Calcolo Ore</Label>
          <Select value={scheduleType} onValueChange={v => setScheduleType(v as 'daily' | 'weekly' | 'monthly')}>
            <SelectTrigger id={`${type}-scheduleType`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="daily">Giornaliero (Standard)</SelectItem>
              <SelectItem value="weekly">Monte Ore Settimanale</SelectItem>
              <SelectItem value="monthly">Monte Ore Mensile</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {scheduleType === 'weekly' && (
             <div className='md:col-span-2'>
                <Label htmlFor={`${type}-weeklyHours`}>Ore Contrattuali Settimanali (Totali)</Label>
                <Input 
                    id={`${type}-weeklyHours`} 
                    type="number" 
                    step="any" 
                    value={weeklyContractualHours} 
                    onChange={(e) => setWeeklyContractualHours(e.target.value)} 
                    min="0" 
                    placeholder="Es: 4.5 oppure 36" 
                />
            </div>
        )}
        {scheduleType === 'monthly' && (
             <div className='md:col-span-2'>
                <Label htmlFor={`${type}-monthlyHours`}>Ore Contrattuali Mensili (Totali)</Label>
                <Input 
                    id={`${type}-monthlyHours`} 
                    type="number" 
                    step="any" 
                    value={monthlyContractualHours} 
                    onChange={(e) => setMonthlyContractualHours(e.target.value)} 
                    min="0" 
                    placeholder="Es: 160" 
                />
            </div>
        )}
      </>
    );

    return (
        <>
            <Card>
                <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <Users className="h-6 w-6 text-primary" />
                        <CardTitle className="text-2xl">Gestione Operatori</CardTitle>
                    </div>
                     <div className="flex flex-col sm:flex-row gap-2">
                        <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
                            <DialogTrigger asChild>
                                <Button>
                                    <PlusCircle className="mr-2 h-4 w-4" /> Aggiungi Operatore
                                </Button>
                            </DialogTrigger>
                            <DialogContent className="sm:max-w-3xl">
                                <form onSubmit={(e) => handleFormSubmit(e, 'add')}>
                                    <DialogHeader>
                                        <DialogTitle>Aggiungi Nuovo Operatore</DialogTitle>
                                        <DialogDescription>
                                            Inserisci i dati e il programma lavorativo settimanale.
                                        </DialogDescription>
                                    </DialogHeader>
                                    <div className="grid gap-6 py-4 max-h-[70vh] overflow-y-auto pr-4">
                                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                            <div>
                                                <Label htmlFor="new-code">Codice Operatore</Label>
                                                <Input id="new-code" value={newOperatorCode} onChange={(e) => setNewOperatorCode(e.target.value)} required />
                                            </div>
                                            <div>
                                                <Label htmlFor="new-firstName">Nome</Label>
                                                <Input id="new-firstName" value={newFirstName} onChange={(e) => setNewFirstName(e.target.value)} required />
                                            </div>
                                            <div>
                                                <Label htmlFor="new-lastName">Cognome</Label>
                                                <Input id="new-lastName" value={newLastName} onChange={(e) => setNewLastName(e.target.value)} required />
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                          {renderSalaryFields(
                                            'new',
                                            newSalaryType, setNewSalaryType,
                                            newHourlyRate, setNewHourlyRate,
                                            newOvertimeRate, setNewOvertimeRate,
                                            newFixedSalary, setNewFixedSalary,
                                            newSickLeaveRate, setNewSickLeaveRate,
                                            newOvertimeHalfHourTrigger, setNewOvertimeHalfHourTrigger,
                                            newOvertimeHourTrigger, setNewOvertimeHourTrigger,
                                            newEntryTolerance, setNewEntryTolerance,
                                            newOrdinaryHalfHourTrigger, setNewOrdinaryHalfHourTrigger,
                                            newOrdinaryHourTrigger, setNewOrdinaryHourTrigger,
                                            newScheduleType, setNewScheduleType,
                                            newWeeklyContractualHours, setNewWeeklyContractualHours,
                                            newMonthlyContractualHours, setNewMonthlyContractualHours
                                          )}
                                        </div>
                                        <div className="flex flex-col sm:flex-row gap-4">
                                            <div className="flex items-center space-x-2">
                                                <Switch id="new-gps" checked={newRequireGps} onCheckedChange={setNewRequireGps} />
                                                <Label htmlFor="new-gps">Richiedi Geolocalizzazione (GPS)</Label>
                                            </div>
                                            <div className="flex items-center space-x-2">
                                                <Switch id="new-showInMonitor" checked={newShowInMonitor} onCheckedChange={setNewShowInMonitor} />
                                                <Label htmlFor="new-showInMonitor">Mostra in WorkForce Monitor</Label>
                                            </div>
                                        </div>
                                        <div>
                                            <Label className="mb-2 block font-semibold text-lg">Programma Lavorativo (Opzionale per Monte Ore)</Label>
                                             <Separator className="my-2" />
                                            {renderWorkScheduleFields(
                                                newWorkSchedule, 
                                                (day, field, value) => handleWorkScheduleChange(setNewWorkSchedule, day, field, value), 
                                                (day) => handleCopyFromPreviousDay(setNewWorkSchedule, day),
                                                'new'
                                            )}
                                        </div>
                                        <div className="pt-2">
                                            {renderReminderFields(
                                                'new',
                                                newShiftRemindersEnabled, setNewShiftRemindersEnabled,
                                                newUseWorkScheduleReminders, setNewUseWorkScheduleReminders,
                                                newReminderAdvanceMinutes, setNewReminderAdvanceMinutes,
                                                newEntryReminderTime, setNewEntryReminderTime,
                                                newExitReminderTime, setNewExitReminderTime
                                            )}
                                        </div>
                                        <div className="pt-2">
                                            <Label className="mb-2 block font-semibold text-lg">Ferie & Permessi (Solo Amministratore)</Label>
                                            <p className="text-xs text-muted-foreground mb-3">Imposta il saldo attuale e quanti giorni/ore maturano automaticamente ogni mese. Il saldo resta salvato anche se elimini i dati dei mesi passati.</p>
                                            <div className="space-y-3">
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                    <div className="space-y-1.5">
                                                        <Label htmlFor="new-ferieBalance">Ferie Residue (ore)</Label>
                                                        <Input id="new-ferieBalance" type="number" step="0.5" value={newFerieBalance} onChange={(e) => setNewFerieBalance(e.target.value)} placeholder="Es: 80" />
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <Label htmlFor="new-ferieAccrual">Maturazione Ferie (ore/mese)</Label>
                                                        <Input id="new-ferieAccrual" type="number" step="0.5" min="0" value={newFerieMonthlyAccrual} onChange={(e) => setNewFerieMonthlyAccrual(e.target.value)} placeholder="Es: 16" />
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                    <div className="space-y-1.5">
                                                        <Label htmlFor="new-permessiBalance">Permessi Ex.Fest. (h)</Label>
                                                        <Input id="new-permessiBalance" type="number" step="0.01" value={newPermessiBalance} onChange={(e) => setNewPermessiBalance(e.target.value)} placeholder="Es: 34.86" />
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <Label htmlFor="new-permessiAccrual">Maturazione Permessi (h/mese)</Label>
                                                        <Input id="new-permessiAccrual" type="number" step="0.5" min="0" value={newPermessiMonthlyAccrual} onChange={(e) => setNewPermessiMonthlyAccrual(e.target.value)} placeholder="Es: 4" />
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                    <div className="space-y-1.5">
                                                        <Label htmlFor="new-rolBalance">Permessi ROL/PAR (h)</Label>
                                                        <Input id="new-rolBalance" type="number" step="0.01" value={newRolBalance} onChange={(e) => setNewRolBalance(e.target.value)} placeholder="Es: 23.08" />
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <Label htmlFor="new-bancaOreBalance">Banca Ore (h)</Label>
                                                        <Input id="new-bancaOreBalance" type="number" step="0.01" value={newBancaOreBalance} onChange={(e) => setNewBancaOreBalance(e.target.value)} placeholder="Es: 18.69" />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                    <DialogFooter>
                                        <Button type="submit">Salva Operatore</Button>
                                    </DialogFooter>
                                </form>
                            </DialogContent>
                        </Dialog>
                        <Dialog open={isMonitorSettingsOpen} onOpenChange={setIsMonitorSettingsOpen}>
                            <DialogTrigger asChild>
                                <Button variant="outline" className="border-emerald-600/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50">
                                    <Smartphone className="mr-2 h-4 w-4" /> Monitor Titolare
                                </Button>
                            </DialogTrigger>
                            <DialogContent className="sm:max-w-xl max-h-[88vh] flex flex-col p-6">
                                <DialogHeader>
                                    <DialogTitle className="flex items-center gap-2 text-xl font-bold">
                                        <Smartphone className="h-5 w-5 text-emerald-600" />
                                        Impostazioni WorkForce Monitor (App Titolare)
                                    </DialogTitle>
                                    <DialogDescription>
                                        Imposta il PIN di accesso del titolare e scegli quali operatori mostrare nell'app per il telefono.
                                    </DialogDescription>
                                </DialogHeader>

                                <div className="space-y-5 py-3 overflow-y-auto flex-1 pr-1">
                                    {/* LINK APP TITOLARE ONLINE */}
                                    <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-2">
                                        <div className="flex items-center justify-between">
                                            <Label className="font-bold text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                                                <Smartphone className="h-4 w-4 text-emerald-600" />
                                                Indirizzo Web App Titolare (Accessibile ovunque su 4G/5G/Wi-Fi)
                                            </Label>
                                            <Badge variant="outline" className="text-[10px] bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                                Online
                                            </Badge>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Input
                                                readOnly
                                                value="https://workforce-hub--studio-9716245358-f94b8.us-east4.hosted.app"
                                                className="font-mono text-xs h-9 bg-background select-all"
                                            />
                                            <Button
                                                type="button"
                                                size="sm"
                                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold shrink-0 h-9 gap-1 text-xs"
                                                onClick={() => {
                                                    const url = 'https://workforce-hub--studio-9716245358-f94b8.us-east4.hosted.app';
                                                    navigator.clipboard.writeText(url);
                                                    toast({ title: 'Link Copiato!', description: 'Puoi inviarlo su WhatsApp o aprirlo sul browser del telefono.' });
                                                }}
                                            >
                                                <Copy className="h-3.5 w-3.5" /> Copia Link
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="shrink-0 h-9"
                                                onClick={() => {
                                                    const url = 'https://workforce-hub--studio-9716245358-f94b8.us-east4.hosted.app';
                                                    window.open(url, '_blank');
                                                }}
                                                title="Apri nel browser"
                                            >
                                                <ExternalLink className="h-3.5 w-3.5" />
                                            </Button>
                                        </div>
                                        <p className="text-[11px] text-muted-foreground">
                                            📱 <strong>Installazione sul telefono</strong>: Apri questo link dal telefono con <strong>Chrome</strong> (Android) o <strong>Safari</strong> (iPhone), poi tocca <strong>"Aggiungi a schermata Home"</strong> per installarla come app.
                                        </p>
                                    </div>

                                    {/* 1. SEZIONE PIN */}
                                    <div className="p-4 rounded-xl border bg-muted/20 space-y-3">
                                        <div className="flex items-center justify-between">
                                            <Label htmlFor="monitor-pin" className="font-semibold text-sm flex items-center gap-2">
                                                <Lock className="h-4 w-4 text-emerald-600" />
                                                PIN di Accesso Titolare
                                            </Label>
                                            <span className="text-[11px] text-muted-foreground font-medium">App WorkForce Monitor</span>
                                        </div>
                                        <div className="flex gap-2">
                                            <Input
                                                id="monitor-pin"
                                                type="text"
                                                inputMode="numeric"
                                                value={monitorPin}
                                                onChange={(e) => setMonitorPin(e.target.value)}
                                                placeholder="Es: 1234"
                                                className="font-mono text-lg font-bold tracking-widest text-center"
                                                required
                                            />
                                            <Button 
                                                type="button" 
                                                onClick={handleSaveMonitorPin}
                                                disabled={isSavingMonitorPin} 
                                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold shrink-0"
                                            >
                                                {isSavingMonitorPin ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                                                Salva PIN
                                            </Button>
                                        </div>
                                        <p className="text-[11px] text-muted-foreground">
                                            Questo PIN serve esclusivamente per l'app WorkForce Monitor. Non viene mostrato nella schermata di login per motivi di sicurezza.
                                        </p>
                                    </div>

                                    <Separator />

                                    {/* 2. SEZIONE OPERATORI VISIBILI */}
                                    <div className="space-y-3">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                            <div>
                                                <Label className="font-semibold text-sm flex items-center gap-2">
                                                    <Users className="h-4 w-4 text-emerald-600" />
                                                    Operatori da mostrare nel Monitor
                                                </Label>
                                                <p className="text-xs text-muted-foreground">
                                                    Visibili: <strong className="text-emerald-600">{operators.filter(o => o.showInMonitor !== false).length}</strong> su {operators.length}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <Button 
                                                    type="button" 
                                                    variant="ghost" 
                                                    size="sm" 
                                                    className="h-8 text-xs font-semibold text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                                                    onClick={() => handleToggleAllMonitor(true)}
                                                >
                                                    Mostra Tutti
                                                </Button>
                                                <Button 
                                                    type="button" 
                                                    variant="ghost" 
                                                    size="sm" 
                                                    className="h-8 text-xs font-semibold text-muted-foreground hover:bg-muted"
                                                    onClick={() => handleToggleAllMonitor(false)}
                                                >
                                                    Nascondi Tutti
                                                </Button>
                                            </div>
                                        </div>

                                        {/* Barra ricerca */}
                                        {operators.length > 4 && (
                                            <div className="relative">
                                                <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
                                                <Input
                                                    type="text"
                                                    placeholder="Cerca per nome o codice..."
                                                    value={monitorSearch}
                                                    onChange={(e) => setMonitorSearch(e.target.value)}
                                                    className="pl-9 h-9 text-xs"
                                                />
                                            </div>
                                        )}

                                        {/* Elenco Operatori */}
                                        <div className="border rounded-xl divide-y max-h-60 overflow-y-auto bg-card">
                                            {operators
                                                .filter(op => {
                                                    if (!monitorSearch.trim()) return true;
                                                    const term = monitorSearch.toLowerCase();
                                                    const full = `${op.firstName || ''} ${op.lastName || ''}`.toLowerCase();
                                                    const code = (op.username || '').toLowerCase();
                                                    return full.includes(term) || code.includes(term);
                                                })
                                                .map(op => {
                                                    const isVisible = op.showInMonitor !== false;
                                                    return (
                                                        <div key={op.id} className="flex items-center justify-between p-3 hover:bg-muted/30 transition-colors">
                                                            <div className="flex items-center gap-3 min-w-0">
                                                                <div className="h-8 w-8 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center justify-center shrink-0">
                                                                    {op.firstName ? op.firstName.charAt(0) : 'O'}
                                                                </div>
                                                                <div className="min-w-0">
                                                                    <p className="text-sm font-semibold truncate leading-tight">
                                                                        {op.firstName} {op.lastName}
                                                                    </p>
                                                                    <p className="text-xs text-muted-foreground truncate">
                                                                        Codice: <span className="font-mono">{op.username}</span>
                                                                    </p>
                                                                </div>
                                                            </div>
                                                            <div className="flex items-center gap-2.5 shrink-0">
                                                                <span className={`text-xs font-semibold ${isVisible ? 'text-emerald-600' : 'text-muted-foreground'}`}>
                                                                    {isVisible ? 'Mostrato' : 'Nascosto'}
                                                                </span>
                                                                <Switch
                                                                    checked={isVisible}
                                                                    onCheckedChange={async (checked) => {
                                                                        if (!firestore) return;
                                                                        try {
                                                                            await updateDoc(doc(firestore, 'app-users', op.id), {
                                                                                showInMonitor: checked
                                                                            });
                                                                            toast({
                                                                                title: checked ? 'Operatore Mostrato' : 'Operatore Nascosto',
                                                                                description: `${op.firstName} ${op.lastName} ${checked ? 'sarà mostrato' : 'non sarà mostrato'} in WorkForce Monitor.`
                                                                            });
                                                                        } catch (err) {
                                                                            toast({ title: 'Errore', description: 'Impossibile aggiornare la visibilità.', variant: 'destructive' });
                                                                        }
                                                                    }}
                                                                />
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                        </div>
                                    </div>
                                </div>

                                <DialogFooter className="pt-3 border-t">
                                    <Button type="button" onClick={() => setIsMonitorSettingsOpen(false)} className="w-full sm:w-auto font-semibold">
                                        Chiudi
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>
                     </div>
                </CardHeader>
                <CardContent>
                    {isLoading ? (
                        <div className="flex justify-center items-center h-40">
                            <Loader2 className="h-8 w-8 animate-spin text-primary" />
                        </div>
                    ) : (
                        <div className="border rounded-md">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Codice</TableHead>
                                        <TableHead>Nome</TableHead>
                                        <TableHead>GPS</TableHead>
                                        <TableHead>Programma</TableHead>
                                        <TableHead className="w-[140px]">Monitor Titolare</TableHead>
                                        <TableHead className="text-right w-[160px]">Azioni</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {operators.map((operator) => {
                                        const pending = pendingCounts[operator.id];
                                        const totalPending = (pending?.shifts || 0) + (pending?.leaves || 0);
                                        return (
                                            <TableRow key={operator.id} onClick={() => router.push(`/dashboard/operators/${operator.id}/shifts`)} className="cursor-pointer">
                                                <TableCell className="font-medium">
                                                    <div className="flex items-center gap-2">
                                                        <span>{operator.username}</span>
                                                        {totalPending > 0 && <Badge variant="destructive">{totalPending}</Badge>}
                                                    </div>
                                                </TableCell>
                                                <TableCell>{`${operator.firstName} ${operator.lastName}`}
                                                    <div className="flex flex-wrap gap-1 mt-1" title={operator.leaveBalancePeriod ? `Aggiornato da busta paga: ${operator.leaveBalancePeriod}` : undefined}>
                                                        <span className="inline-flex items-center rounded bg-rose-500/10 text-rose-700 dark:text-rose-300 px-1.5 py-0.5 text-[10px] font-semibold">
                                                            Ferie: {formatFerieHoursWithDays(operator.ferieBalance || 0, operator)}{operator.ferieMonthlyAccrual ? ` (+${operator.ferieMonthlyAccrual}h/m)` : ''}
                                                        </span>
                                                        <span className="inline-flex items-center rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 text-[10px] font-semibold">
                                                            Ex.Fest.: {roundLeaveValue(operator.permessiBalance || 0)} h{operator.permessiMonthlyAccrual ? ` (+${operator.permessiMonthlyAccrual}/m)` : ''}
                                                        </span>
                                                        <span className="inline-flex items-center rounded bg-blue-500/10 text-blue-700 dark:text-blue-300 px-1.5 py-0.5 text-[10px] font-semibold">
                                                            ROL/PAR: {roundLeaveValue(operator.rolBalance || 0)} h
                                                        </span>
                                                        <span className="inline-flex items-center rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 text-[10px] font-semibold">
                                                            Banca Ore: {roundLeaveValue(operator.bancaOreBalance || 0)} h
                                                        </span>
                                                    </div>
                                                </TableCell>
                                                <TableCell>
                                                    {operator.requireGps ?? true ? <CheckCircle className="h-5 w-5 text-green-500" /> : <XCircle className="h-5 w-5 text-red-500" />}
                                                </TableCell>
                                                <TableCell>{formatWorkSchedule(operator)}</TableCell>
                                                <TableCell onClick={(e) => e.stopPropagation()}>
                                                    <div className="flex items-center gap-2">
                                                        <Switch 
                                                            checked={operator.showInMonitor !== false}
                                                            onCheckedChange={async (checked) => {
                                                                if (!firestore) return;
                                                                try {
                                                                    await updateDoc(doc(firestore, 'app-users', operator.id), {
                                                                        showInMonitor: checked
                                                                    });
                                                                    toast({
                                                                        title: checked ? 'Visibile nel Monitor' : 'Nascosto dal Monitor',
                                                                        description: `${operator.firstName} ${operator.lastName} ${checked ? 'sarà mostrato' : 'non sarà mostrato'} in WorkForce Monitor.`
                                                                    });
                                                                } catch (err) {
                                                                    toast({ title: 'Errore', description: 'Impossibile aggiornare la visibilità.', variant: 'destructive' });
                                                                }
                                                            }}
                                                        />
                                                        <span className="text-xs text-muted-foreground hidden sm:inline">
                                                            {operator.showInMonitor !== false ? 'Visibile' : 'Nascosto'}
                                                        </span>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                                                    <Button variant="ghost" size="icon" onClick={() => { 
                                                        setSelectedOperator(operator); 
                                                        setEditingOperatorCode(operator.username); 
                                                        setEditingFirstName(operator.firstName); 
                                                        setEditingLastName(operator.lastName); 
                                                        setEditingRequireGps(operator.requireGps ?? true); 
                                                        setEditingShowInMonitor(operator.showInMonitor !== false);
                                                        setEditingWorkSchedule(operator.workSchedule || {}); 
                                                        setEditingOvertimeHalfHourTrigger(operator.overtimeHalfHourTrigger ?? 25); 
                                                        setEditingOvertimeHourTrigger(operator.overtimeHourTrigger ?? 45); 
                                                        setEditingSalaryType(operator.salaryType || 'hourly'); 
                                                        setEditingHourlyRate(operator.hourlyRate || ''); 
                                                        setEditingOvertimeRate(operator.overtimeRate || ''); 
                                                        setEditingFixedSalary(operator.fixedSalary || ''); 
                                                        setEditingSickLeaveRate(operator.sickLeaveRate || ''); 
                                                        setEditingEntryTolerance(operator.entryTolerance ?? 15); 
                                                        setEditingOrdinaryHalfHourTrigger(operator.ordinaryHalfHourTrigger ?? 25); 
                                                        setEditingOrdinaryHourTrigger(operator.ordinaryHourTrigger ?? 45); 
                                                        setEditingScheduleType(operator.scheduleType || 'daily'); 
                                                        setEditingWeeklyContractualHours(operator.weeklyContractualHours || '');
                                                        setEditingMonthlyContractualHours(operator.monthlyContractualHours || ''); 
                                                        let empDateStr = '';
                                                        if (operator.employmentStartDate) {
                                                            if (typeof (operator.employmentStartDate as any).toDate === 'function') {
                                                                try { empDateStr = format((operator.employmentStartDate as any).toDate(), 'yyyy-MM-dd'); } catch (e) { empDateStr = ''; }
                                                            } else if (operator.employmentStartDate as any instanceof Date) {
                                                                try { empDateStr = format(operator.employmentStartDate as any, 'yyyy-MM-dd'); } catch (e) { empDateStr = ''; }
                                                            } else if (typeof operator.employmentStartDate === 'string') {
                                                                empDateStr = (operator.employmentStartDate as string).slice(0, 10);
                                                            } else if ((operator.employmentStartDate as any).seconds) {
                                                                try { empDateStr = format(new Date((operator.employmentStartDate as any).seconds * 1000), 'yyyy-MM-dd'); } catch (e) { empDateStr = ''; }
                                                            }
                                                        }
                                                        setEditingEmploymentStartDate(empDateStr);
                                                        setEditingShiftRemindersEnabled(operator.shiftRemindersEnabled ?? false);
                                                        setEditingUseWorkScheduleReminders(operator.useWorkScheduleReminders ?? true);
                                                        setEditingReminderAdvanceMinutes(operator.reminderAdvanceMinutes ?? 10);
                                                        setEditingEntryReminderTime(operator.entryReminderTime || '');
                                                        setEditingExitReminderTime(operator.exitReminderTime || '');
                                                        setEditingFerieBalance(operator.ferieBalance ?? 0);
                                                        setEditingFerieMonthlyAccrual(operator.ferieMonthlyAccrual ?? 0);
                                                        setEditingPermessiBalance(operator.permessiBalance ?? 0);
                                                        setEditingPermessiMonthlyAccrual(operator.permessiMonthlyAccrual ?? 0);
                                                        setEditingRolBalance(operator.rolBalance ?? 0);
                                                        setEditingBancaOreBalance(operator.bancaOreBalance ?? 0);
                                                        setIsEditDialogOpen(true);
                                                    }}>
                                                        <Pencil className="h-4 w-4" />
                                                    </Button>
                                                    <Button variant="ghost" size="icon" onClick={() => setOperatorToDelete(operator)}>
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

            <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
                <DialogContent className="sm:max-w-3xl">
                    <form onSubmit={(e) => handleFormSubmit(e, 'edit')}>
                        <DialogHeader>
                            <DialogTitle>Modifica Operatore</DialogTitle>
                            <DialogDescription>
                                Modifica i dati e il programma lavorativo dell'operatore.
                            </DialogDescription>
                        </DialogHeader>
                         <div className="grid gap-6 py-4 max-h-[70vh] overflow-y-auto pr-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                 <div>
                                    <Label htmlFor="editing-code">Codice Operatore</Label>
                                    <Input id="editing-code" value={editingOperatorCode} onChange={(e) => setEditingOperatorCode(e.target.value)} required />
                                </div>
                                <div>
                                    <Label htmlFor="editing-firstName">Nome</Label>
                                    <Input id="editing-firstName" value={editingFirstName} onChange={(e) => setEditingFirstName(e.target.value)} required />
                                </div>
                                <div>
                                    <Label htmlFor="editing-lastName">Cognome</Label>
                                    <Input id="editing-lastName" value={editingLastName} onChange={(e) => setEditingLastName(e.target.value)} required />
                                </div>
                            </div>
                             <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                {renderSalaryFields(
                                    'edit',
                                    editingSalaryType, setEditingSalaryType,
                                    editingHourlyRate, setEditingHourlyRate,
                                    editingOvertimeRate, setEditingOvertimeRate,
                                    editingFixedSalary, setEditingFixedSalary,
                                    editingSickLeaveRate, setEditingSickLeaveRate,
                                    editingOvertimeHalfHourTrigger, setEditingOvertimeHalfHourTrigger,
                                    editingOvertimeHourTrigger, setEditingOvertimeHourTrigger,
                                    editingEntryTolerance, setEditingEntryTolerance,
                                    editingOrdinaryHalfHourTrigger, setEditingOrdinaryHalfHourTrigger,
                                    editingOrdinaryHourTrigger, setEditingOrdinaryHourTrigger,
                                    editingScheduleType, setEditingScheduleType,
                                    editingWeeklyContractualHours, setEditingWeeklyContractualHours,
                                    editingMonthlyContractualHours, setEditingMonthlyContractualHours
                                  )}
                            </div>
                            <div className="flex flex-col sm:flex-row gap-4">
                                <div className="flex items-center space-x-2">
                                    <Switch id="edit-gps" checked={editingRequireGps} onCheckedChange={setEditingRequireGps} />
                                    <Label htmlFor="edit-gps">Richiedi Geolocalizzazione (GPS)</Label>
                                </div>
                                <div className="flex items-center space-x-2">
                                    <Switch id="edit-showInMonitor" checked={editingShowInMonitor} onCheckedChange={setEditingShowInMonitor} />
                                    <Label htmlFor="edit-showInMonitor">Mostra in WorkForce Monitor</Label>
                                </div>
                            </div>
                            <div>
                                <Label className="mb-2 block font-semibold text-lg">Programma Lavorativo (Opzionale per Monte Ore)</Label>
                                <Separator className="my-2" />
                                {renderWorkScheduleFields(
                                    editingWorkSchedule, 
                                    (day, field, value) => handleWorkScheduleChange(setEditingWorkSchedule, day, field, value), 
                                    (day) => handleCopyFromPreviousDay(setEditingWorkSchedule, day),
                                    'edit'
                                )}
                            </div>
                            <div className="pt-2">
                                {renderReminderFields(
                                    'edit',
                                    editingShiftRemindersEnabled, setEditingShiftRemindersEnabled,
                                    editingUseWorkScheduleReminders, setEditingUseWorkScheduleReminders,
                                    editingReminderAdvanceMinutes, setEditingReminderAdvanceMinutes,
                                    editingEntryReminderTime, setEditingEntryReminderTime,
                                    editingExitReminderTime, setEditingExitReminderTime
                                )}
                            </div>
                            <div className="pt-2">
                                <Label className="mb-2 block font-semibold text-lg">Ferie & Permessi (Solo Amministratore)</Label>
                                <p className="text-xs text-muted-foreground mb-3">Modifica manualmente il saldo o imposta la maturazione mensile automatica. Il saldo resta persistente anche cancellando i dati dei mesi passati.</p>
                                <div className="space-y-3">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="edit-ferieBalance">Ferie Residue (ore)</Label>
                                            <Input id="edit-ferieBalance" type="number" step="0.5" value={editingFerieBalance} onChange={(e) => setEditingFerieBalance(e.target.value)} placeholder="Es: 80" />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="edit-ferieAccrual">Maturazione Ferie (ore/mese)</Label>
                                            <Input id="edit-ferieAccrual" type="number" step="0.5" min="0" value={editingFerieMonthlyAccrual} onChange={(e) => setEditingFerieMonthlyAccrual(e.target.value)} placeholder="Es: 16" />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="edit-permessiBalance">Permessi Ex.Fest. (h)</Label>
                                            <Input id="edit-permessiBalance" type="number" step="0.01" value={editingPermessiBalance} onChange={(e) => setEditingPermessiBalance(e.target.value)} placeholder="Es: 34.86" />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="edit-permessiAccrual">Maturazione Permessi (h/mese)</Label>
                                            <Input id="edit-permessiAccrual" type="number" step="0.5" min="0" value={editingPermessiMonthlyAccrual} onChange={(e) => setEditingPermessiMonthlyAccrual(e.target.value)} placeholder="Es: 4" />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="edit-rolBalance">Permessi ROL/PAR (h)</Label>
                                            <Input id="edit-rolBalance" type="number" step="0.01" value={editingRolBalance} onChange={(e) => setEditingRolBalance(e.target.value)} placeholder="Es: 23.08" />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="edit-bancaOreBalance">Banca Ore (h)</Label>
                                            <Input id="edit-bancaOreBalance" type="number" step="0.01" value={editingBancaOreBalance} onChange={(e) => setEditingBancaOreBalance(e.target.value)} placeholder="Es: 18.69" />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <DialogFooter>
                            <Button type="submit">Salva Modifiche</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!operatorToDelete} onOpenChange={(open) => !open && setOperatorToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Sei sicuro?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Questa azione eliminerà l'operatore "{operatorToDelete?.firstName} {operatorToDelete?.lastName}" dal database in modo permanente. Questa azione non può essere annullata.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Annulla</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteOperator}>Elimina</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

        </>
    );
}

    