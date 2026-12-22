
'use client';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useFirestore, FirestorePermissionError, errorEmitter } from '@/firebase';
import { collection, query, where, Timestamp, getDocs, onSnapshot, doc, setDoc, getDoc, writeBatch, orderBy, limit } from 'firebase/firestore';
import { Loader2, Printer, Euro, Trash2, Pencil, Plus, ChevronLeft, ChevronRight, AlertTriangle, Briefcase, Plane, Stethoscope, UserCheck, Download, RefreshCw, Banknote } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { format, startOfMonth, endOfMonth as dfnsEndOfMonth, subMonths, addMonths } from 'date-fns';
import { it } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { processMonthlyData, MonthlySummary } from '@/lib/calculations';
import { Separator } from '@/components/ui/separator';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import Link from 'next/link';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogHeader, AlertDialogTitle, AlertDialogFooter } from '@/components/ui/alert-dialog';


type Operator = {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    workSchedule: any;
    overtimeHalfHourTrigger?: number;
    overtimeHourTrigger?: number;
    salaryType?: 'hourly' | 'fixed';
    hourlyRate?: number;
    overtimeRate?: number;
    fixedSalary?: number;
    sickLeaveRate?: number;
    scheduleType?: 'daily' | 'weekly' | 'monthly';
    weeklyContractualHours?: number;
    monthlyContractualHours?: number;
};

type ManualTotals = {
    ferieDays?: number | string;
    permessoHours?: number | string;
    malattiaDays?: number | string;
    totalDueOverride?: number;
    ordinaryWorkedDays?: number | string;
    ordinaryCost?: number;
    overtimeHours?: number | string;
    overtimeCost?: number;
    malattiaCost?: number;
    permessoCost?: number;
    ferieCost?: number;
    absenceDays?: number | string;
    bonusAmount?: number | string;
    [key: string]: any;
};

type VisibilitySettings = {
    ordinaryWorkedDays: boolean;
    showWorkedHours: boolean;
    ordinaryHours: boolean;
    overtimeHours: boolean;
    ferieDays: boolean;
    permessoHours: boolean;
    malattiaDays: boolean;
    absenceDays: boolean;
    ordinaryCost: boolean;
    overtimeCost: boolean;
    ferieCost: boolean;
    permessoCost: boolean;
    malattiaCost: boolean;
    anticipiAmount?: boolean;
    bonusAmount?: boolean;
    compactMode: boolean;
};


const MonthlyReportPage = () => {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [currentMonth, setCurrentMonth] = useState<Date>(() => {
        if (typeof window !== 'undefined') {
            const saved = sessionStorage.getItem('monthlyReport_currentMonth');
            if (saved) return new Date(saved);
        }
        return new Date();
    });
    const [operators, setOperators] = useState<Operator[]>([]);
    const [summaries, setSummaries] = useState<Map<string, MonthlySummary>>(new Map());
    const [isLoading, setIsLoading] = useState(true);
    const [selectedOperatorIds, setSelectedOperatorIds] = useState<Set<string>>(() => {
        if (typeof window !== 'undefined') {
            const saved = sessionStorage.getItem('monthlyReport_selectedOperatorIds');
            if (saved) return new Set(JSON.parse(saved));
        }
        return new Set();
    });
    const [visibility, setVisibility] = useState<Record<string, VisibilitySettings>>(() => {
        if (typeof window !== 'undefined') {
            const saved = sessionStorage.getItem('monthlyReport_visibility');
            if (saved) return JSON.parse(saved);
        }
        return {};
    });
    const [globalCompactMode, setGlobalCompactMode] = useState<boolean>(() => {
        if (typeof window !== 'undefined') {
            const saved = sessionStorage.getItem('monthlyReport_globalCompactMode');
            if (saved) return JSON.parse(saved);
        }
        return false;
    });
    const [showAnticipiInCompact, setShowAnticipiInCompact] = useState<boolean>(() => {
        if (typeof window !== 'undefined') {
            const saved = sessionStorage.getItem('monthlyReport_showAnticipiInCompact');
            if (saved !== null) return JSON.parse(saved);
        }
        return true;
    });

    // Save state to sessionStorage
    useEffect(() => {
        if (typeof window !== 'undefined') {
            sessionStorage.setItem('monthlyReport_currentMonth', currentMonth.toISOString());
            sessionStorage.setItem('monthlyReport_globalCompactMode', JSON.stringify(globalCompactMode));
            sessionStorage.setItem('monthlyReport_showAnticipiInCompact', JSON.stringify(showAnticipiInCompact));
            sessionStorage.setItem('monthlyReport_visibility', JSON.stringify(visibility));
            sessionStorage.setItem('monthlyReport_selectedOperatorIds', JSON.stringify(Array.from(selectedOperatorIds)));
        }
    }, [currentMonth, globalCompactMode, showAnticipiInCompact, visibility, selectedOperatorIds]);

    const [manualOverrides, setManualOverrides] = useState<Record<string, ManualTotals>>({});
    const [editingTotal, setEditingTotal] = useState<{ operatorId: string, type: string, currentValue: any } | null>(null);
    const [totalContent, setTotalContent] = useState('');

    const [isCleaning, setIsCleaning] = useState(false);
    const [isCleanConfirmOpen, setIsCleanConfirmOpen] = useState(false);


    const fetchOverridesForMonth = useCallback(async (date: Date) => {
        if (!firestore || operators.length === 0) return;

        const monthId = format(date, 'yyyy-MM');
        const newOverrides: Record<string, ManualTotals> = {};

        for (const op of operators) {
            const overrideDocRef = doc(firestore, `app-users/${op.id}/monthly-overrides`, monthId);
            try {
                const docSnap = await getDoc(overrideDocRef);
                if (docSnap.exists()) {
                    newOverrides[op.id] = docSnap.data();
                }
            } catch (error: any) {
                 if (error.code === 'permission-denied') {
                    errorEmitter.emit('permission-error', new FirestorePermissionError({
                        operation: 'get',
                        path: overrideDocRef.path
                    }));
                } else {
                    console.error(`Error fetching override for operator ${op.id}:`, error);
                }
            }
        }
        setManualOverrides(newOverrides);

    }, [firestore, operators]);


    useEffect(() => {
        if (!firestore) return;
        const q = query(collection(firestore, 'app-users'), where('role', '==', 'operator'));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            const ops = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Operator));
            ops.sort((a,b) => (a.firstName + a.lastName).localeCompare(b.firstName + b.lastName));
            setOperators(ops);
            // Configure visibilities
            setVisibility(prev => {
                const newVis = { ...prev };
                let hasChanges = false;
                ops.forEach(op => {
                    if (!newVis[op.id]) {
                        newVis[op.id] = {
                            ordinaryWorkedDays: true,
                            showWorkedHours: true, 
                            ordinaryHours: true,
                            overtimeHours: true,
                            ferieDays: true,
                            permessoHours: true,
                            malattiaDays: true,
                            absenceDays: true,
                            ordinaryCost: true,
                            overtimeCost: true,
                            ferieCost: true,
                            permessoCost: true,
                            malattiaCost: true,
                            anticipiAmount: true,
                            bonusAmount: true,
                            compactMode: false,
                        };
                        hasChanges = true;
                    } else {
                        if (newVis[op.id].anticipiAmount === undefined) {
                            newVis[op.id].anticipiAmount = true;
                            hasChanges = true;
                        }
                        if (newVis[op.id].bonusAmount === undefined) {
                            newVis[op.id].bonusAmount = true;
                            hasChanges = true;
                        }
                    }
                });
                return hasChanges ? newVis : prev;
            });
        });
        return () => unsubscribe();
    }, [firestore]);

    const fetchDataForMonth = useCallback(async (date: Date) => {
        if (!firestore || operators.length === 0) {
            if (operators.length > 0) setIsLoading(false);
            return;
        }
        setIsLoading(true);

        const monthStart = startOfMonth(date);
        const monthEnd = dfnsEndOfMonth(date);
        
        const queryStart = subMonths(monthStart, 1);
        const queryEnd = addMonths(monthEnd, 1);

        try {
            const monthId = format(date, 'yyyy-MM');
            const overridesRef = doc(firestore, 'reports', `foglio-presenze-overrides-${monthId}`);
            const overridesSnap = await getDoc(overridesRef);
            const centralOverrides = overridesSnap.exists() ? (overridesSnap.data().overrides || {}) : {};

            const promises = operators.map(async (op) => {
                const timbratureQuery = query(
                    collection(firestore, `app-users/${op.id}/timbrature`),
                    where('timestamp', '>=', monthStart),
                    where('timestamp', '<=', monthEnd)
                );
                const requestsQuery = query(
                    collection(firestore, `app-users/${op.id}/requests`),
                    where('status', '==', 'approvato')
                );
                const straordinariQuery = query(
                    collection(firestore, `app-users/${op.id}/straordinari`),
                    where('date', '>=', queryStart),
                    where('date', '<=', queryEnd)
                );


                const [timbratureSnap, requestsSnap, straordinariSnap] = await Promise.all([
                    getDocs(timbratureQuery),
                    getDocs(requestsQuery),
                    getDocs(straordinariQuery)
                ]);

                const timbratureData = timbratureSnap.docs.map(d => ({...d.data(), id: d.id} as any));
                const requestsData = requestsSnap.docs.map(d => ({...d.data(), id: d.id} as any));
                const straordinariData = straordinariSnap.docs.map(d => ({...d.data(), id: d.id} as any));

                let employmentStartDate: Date | undefined;
                if ((op as any).employmentStartDate) {
                    employmentStartDate = (op as any).employmentStartDate.toDate();
                }
                const { monthlySummary } = processMonthlyData(date, op, { timbrature: timbratureData, requests: requestsData, straordinari: straordinariData, overrides: centralOverrides }, employmentStartDate);
                return { opId: op.id, summary: monthlySummary, employmentStartDate };
            });

            const results = await Promise.all(promises);
            const newSummaries = new Map<string, MonthlySummary>();
            results.forEach(({ opId, summary }) => {
                if (summary) newSummaries.set(opId, summary);
            });
            setSummaries(newSummaries);
            await fetchOverridesForMonth(date);

        } catch (error) {
            console.error("Error fetching monthly report data:", error);
            toast({ title: 'Errore', description: 'Impossibile caricare le report mensile.', variant: 'destructive' });
        } finally {
            setIsLoading(false);
        }
    }, [firestore, operators, toast, fetchOverridesForMonth]);

    useEffect(() => {
        if (operators.length > 0) {
            fetchDataForMonth(currentMonth);
        } else if (operators.length === 0) {
             setIsLoading(false);
        }
    }, [currentMonth, operators, fetchDataForMonth]);

    const handleMonthChange = (offset: number) => {
        setCurrentMonth(prev => {
            const newDate = new Date(prev);
            newDate.setMonth(newDate.getMonth() + offset);
            return newDate;
        });
    };
    
    const handleOpenPrintPreview = () => {
        if (selectedOperatorIds.size === 0) {
            toast({ title: 'Nessun operatore selezionato', description: 'Seleziona almeno un operatore da includere nel report.', variant: 'destructive'});
            return;
        }
        const monthString = format(currentMonth, 'yyyy-MM');
        const operatorIdsString = Array.from(selectedOperatorIds).join(',');
        
        const queryParams = new URLSearchParams({
            month: monthString,
            operators: operatorIdsString,
            globalCompact: String(globalCompactMode),
            showAnticipiCompact: String(showAnticipiInCompact),
            autoPrint: 'true',
            _cb: String(Date.now())
        });

        // Add visibility params
        for (const opId of Array.from(selectedOperatorIds)) {
            const opVisibility = visibility[opId] || {};
            for (const [key, value] of Object.entries(opVisibility)) {
                queryParams.append(`${key}_${opId}`, String(value));
            }
        }
        
        window.open(`/dashboard/monthly-report/print?${queryParams.toString()}`, '_blank');
    };

    const handleDownloadPdf = () => {
        if (selectedOperatorIds.size === 0) {
            toast({ title: 'Nessun operatore selezionato', description: 'Seleziona almeno un operatore.', variant: 'destructive'});
            return;
        }
        const monthString = format(currentMonth, 'yyyy-MM');
        const operatorIdsString = Array.from(selectedOperatorIds).join(',');
        const queryParams = new URLSearchParams({
            month: monthString,
            operators: operatorIdsString,
            globalCompact: String(globalCompactMode),
            showAnticipiCompact: String(showAnticipiInCompact),
            autoDownload: 'true',
            _cb: String(Date.now())
        });

        for (const opId of Array.from(selectedOperatorIds)) {
            const opVisibility = visibility[opId] || {};
            for (const [key, value] of Object.entries(opVisibility)) {
                queryParams.append(`${key}_${opId}`, String(value));
            }
        }
        
        window.open(`/dashboard/monthly-report/print?${queryParams.toString()}`, '_blank');
    };

    const calculateTotalDue = (opId: string, op: Operator, summary: MonthlySummary | undefined, visibilitySettings: VisibilitySettings | undefined) => {
        const override = manualOverrides[opId] || {};
        if (override?.totalDueOverride !== undefined) {
            return override.totalDueOverride;
        }
        
        if (!summary || !visibilitySettings) return 0;
        
        const festivitaCost = summary.festivitaCost || 0;
        const ordinaryCost = override.ordinaryCost !== undefined ? Number(override.ordinaryCost) : ((op.salaryType === 'fixed' 
            ? (op.fixedSalary || 0) 
            : (summary.ordinaryHours || 0) * (op.hourlyRate || 0)) + festivitaCost);
        
        const overtimeCost = override.overtimeCost !== undefined ? Number(override.overtimeCost) : (summary.overtimeHours || 0) * (op.overtimeRate || 0);
        const ferieCost = override.ferieCost !== undefined ? Number(override.ferieCost) : summary.ferieCost || 0;
        const permessoCost = override.permessoCost !== undefined ? Number(override.permessoCost) : summary.permessoCost || 0;
        const malattiaCost = override.malattiaCost !== undefined ? Number(override.malattiaCost) : summary.malattiaCost || 0;

        let total = 0;
        if (visibilitySettings.ordinaryCost) total += ordinaryCost;
        if (visibilitySettings.overtimeCost) total += overtimeCost;
        if (visibilitySettings.ferieCost) total += ferieCost;
        if (visibilitySettings.permessoCost) total += permessoCost;
        if (visibilitySettings.malattiaCost) total += malattiaCost;
        
        // Detrazione anticipi sullo stipendio
        const anticipiAmount = override.anticipiAmount !== undefined 
            ? Number(override.anticipiAmount) 
            : (summary.anticipiAmount || 0);
        if (anticipiAmount > 0) {
            total = Math.max(0, total - anticipiAmount);
        }
        
        return total;
    }
    
    const handleSelectAll = (checked: boolean) => {
        if (checked) {
            setSelectedOperatorIds(new Set(operators.filter(op => !op.firstName.toLowerCase().includes('test') && !op.lastName.toLowerCase().includes('test')).map(op => op.id)));
        } else {
            setSelectedOperatorIds(new Set());
        }
    };

    const handleSelectOperator = (operatorId: string, checked: boolean) => {
        setSelectedOperatorIds(prev => {
            const newSet = new Set(prev);
            if (checked) {
                newSet.add(operatorId);
            } else {
                newSet.delete(operatorId);
            }
            return newSet;
        });
    };

    const handleCleanMonth = async () => {
        if (!firestore || selectedOperatorIds.size === 0 || !currentMonth) return;
        setIsCleaning(true);

        const monthStart = startOfMonth(currentMonth);
        const monthEnd = dfnsEndOfMonth(currentMonth);
        const batch = writeBatch(firestore);

        try {
            for (const operatorId of Array.from(selectedOperatorIds)) {
                // Timbrature
                const timbratureQuery = query(collection(firestore, `app-users/${operatorId}/timbrature`), where('timestamp', '>=', monthStart), where('timestamp', '<=', monthEnd));
                const timbratureSnap = await getDocs(timbratureQuery);
                timbratureSnap.forEach(doc => batch.delete(doc.ref));

                // Straordinari
                const straordinariQuery = query(collection(firestore, `app-users/${operatorId}/straordinari`), where('date', '>=', monthStart), where('date', '<=', monthEnd));
                const straordinariSnap = await getDocs(straordinariQuery);
                straordinariSnap.forEach(doc => batch.delete(doc.ref));

                // Requests
                const requestsQuery = query(collection(firestore, `app-users/${operatorId}/requests`), where('startDate', '>=', monthStart), where('startDate', '<=', monthEnd));
                const requestsSnap = await getDocs(requestsQuery);
                requestsSnap.forEach(doc => batch.delete(doc.ref));

                // Daily Notes
                const notesQuery = query(collection(firestore, `app-users/${operatorId}/daily-notes`), where('__name__', '>=', format(monthStart, 'yyyy-MM-dd')), where('__name__', '<=', format(monthEnd, 'yyyy-MM-dd')));
                const notesSnap = await getDocs(notesQuery);
                notesSnap.forEach(doc => batch.delete(doc.ref));

                // Monthly Overrides
                const monthId = format(currentMonth, 'yyyy-MM');
                const overrideDocRef = doc(firestore, `app-users/${operatorId}/monthly-overrides`, monthId);
                batch.delete(overrideDocRef);
            }

            await batch.commit();
            toast({ title: "Successo!", description: `I dati per gli operatori selezionati sono stati eliminati per ${format(currentMonth, 'MMMM yyyy', { locale: it })}.` });
            fetchDataForMonth(currentMonth);
            setSelectedOperatorIds(new Set());
        } catch (error) {
            console.error("Errore pulizia mese:", error);
            toast({ title: "Errore", description: "Impossibile completare la pulizia.", variant: "destructive" });
        } finally {
            setIsCleaning(false);
            setIsCleanConfirmOpen(false);
        }
    };
    
    const handleSaveTotal = async () => {
        if (!editingTotal || !firestore) return;
        const { operatorId, type } = editingTotal;
        const monthId = format(currentMonth, 'yyyy-MM');
        const overrideDocRef = doc(firestore, `app-users/${operatorId}/monthly-overrides`, monthId);

        let newValue: number | string = totalContent;
        if (totalContent.trim() === '') {
            // Delete key if empty
            newValue = '';
        } else {
            const asNum = Number(totalContent.replace(',', '.'));
            if (!isNaN(asNum) && totalContent.trim() !== '') {
                newValue = asNum;
            }
        }
        
        const updateData = { [type]: newValue };

        setDoc(overrideDocRef, updateData, { merge: true })
            .then(() => {
                fetchOverridesForMonth(currentMonth);
                toast({ title: 'Successo', description: 'Valore aggiornato correttamente.' });
            })
            .catch(error => {
                if (error.code === 'permission-denied') {
                    errorEmitter.emit('permission-error', new FirestorePermissionError({
                        operation: 'write',
                        path: overrideDocRef.path,
                        requestResourceData: updateData
                    }));
                } else {
                    console.error("Error saving override:", error);
                    toast({ title: 'Errore', description: 'Impossibile salvare la rettifica.', variant: 'destructive' });
                }
            })
            .finally(() => {
                setEditingTotal(null);
                setTotalContent('');
            });
        
        setManualOverrides(prev => ({
            ...prev,
            [operatorId]: {
                ...(prev[operatorId] || {}),
                [type]: newValue
            }
        }));
        toast({ title: 'Rettifica Salvata', description: 'Il nuovo valore è stato salvato in modo permanente per questo mese.'});
        setEditingTotal(null);
        setTotalContent('');
    };

    const handleResetOverrides = async (operatorId: string) => {
        if (!firestore) return;
        
        try {
            const monthId = format(currentMonth, 'yyyy-MM');
            const overrideDocRef = doc(firestore, `app-users/${operatorId}/monthly-overrides`, monthId);
            
            // Actually delete the document to reset everything
            const batch = writeBatch(firestore);
            batch.delete(overrideDocRef);
            await batch.commit();
            
            // Update local state
            setManualOverrides(prev => {
                const newState = { ...prev };
                delete newState[operatorId];
                return newState;
            });
            
            toast({ title: 'Ripristinato', description: 'Valori originali ripristinati per questo operatore.' });
        } catch (error) {
            console.error("Error resetting overrides:", error);
            toast({ title: 'Errore', description: 'Impossibile ripristinare i valori.', variant: 'destructive' });
        }
    };

    const handleVisibilityChange = (operatorId: string, key: keyof VisibilitySettings) => {
        setVisibility(prev => {
            const currentSettings: VisibilitySettings = prev[operatorId] || {
                ordinaryWorkedDays: true, showWorkedHours: true, ordinaryHours: true, overtimeHours: true, ferieDays: true,
                permessoHours: true, malattiaDays: true, absenceDays: true, ordinaryCost: true,
                overtimeCost: true, ferieCost: true, permessoCost: true, malattiaCost: true, anticipiAmount: true, bonusAmount: true, compactMode: false,
            };
            return {
                ...prev,
                [operatorId]: { ...currentSettings, [key]: !currentSettings[key] }
            };
        });
    };

    const getDialogTitleForType = (type?: string) => {
        switch (type) {
            case 'ferieDays': return 'Rettifica Ferie (giorni)';
            case 'permessoHours': return 'Rettifica Permessi (ore)';
            case 'malattiaDays': return 'Rettifica Malattia (giorni)';
            case 'totalDueOverride': return 'Rettifica Totale Dovuto (€)';
            case 'ordinaryWorkedDays': return 'Rettifica Giorni Lavorati';
            case 'ordinaryCost': return 'Rettifica Totale Ordinarie (€)';
            case 'overtimeHours': return 'Rettifica Ore Straordinarie';
            case 'overtimeCost': return 'Rettifica Totale Straordinari (€)';
            case 'malattiaCost': return 'Rettifica Totale Malattia (€)';
            case 'permessoCost': return 'Rettifica Totale Permessi (€)';
            case 'ferieCost': return 'Rettifica Totale Ferie (€)';
            case 'absenceDays': return 'Rettifica Assenze (giorni)';
            case 'anticipiAmount': return 'Rettifica Anticipo Stipendio (€)';
            case 'bonusAmount': return 'Aggiungi / Modifica Bonus Mensile (€)';
            default: return 'Rettifica Valore';
        }
    }

    const InfoCard = ({
        opId,
        title,
        value,
        subtext,
        icon: Icon,
        visibilityKey,
        extraSwitchKey,
        extraSwitchLabel,
        editKey,
        currentRawValue
    }: {
        opId: string;
        title: string;
        value: string | number;
        subtext?: string;
        icon: React.ElementType;
        visibilityKey: keyof VisibilitySettings;
        extraSwitchKey?: keyof VisibilitySettings;
        extraSwitchLabel?: string;
        editKey: string;
        currentRawValue: string | number;
    }) => {
        const opVisibility = visibility[opId];
        const isVisible = opVisibility ? opVisibility[visibilityKey] : true;
        const isExtraSwitchVisible = extraSwitchKey ? (opVisibility ? opVisibility[extraSwitchKey] : true) : false;
        const isOverridden = manualOverrides[opId]?.[editKey] !== undefined;

        return (
            <div className={cn("flex flex-col p-2 border rounded-md transition-all", !isVisible && "bg-muted/50")}>
                <div className="flex justify-between items-center text-xs text-muted-foreground">
                    <span>{title}</span>
                    <Switch
                        checked={isVisible}
                        onCheckedChange={() => handleVisibilityChange(opId, visibilityKey)}
                        className="h-4 w-7 [&>span]:h-3 [&>span]:w-3 [&>span]:data-[state=checked]:translate-x-3"
                    />
                </div>
                 {isVisible && (
                    <>
                        <div className="flex items-center gap-2 mt-1">
                            <div className={cn('font-bold', isOverridden && 'text-primary underline decoration-dotted')}>
                                {value}
                            </div>
                            <Button 
                                variant="ghost" 
                                size="icon" 
                                className="h-5 w-5 ml-auto text-muted-foreground hover:text-foreground" 
                                onClick={() => {
                                    setEditingTotal({ operatorId: opId, type: editKey, currentValue: currentRawValue });
                                    setTotalContent(String(currentRawValue));
                                }}
                            >
                                <Pencil className="h-3 w-3" />
                            </Button>
                        </div>
                        {subtext && <span className="text-xs text-muted-foreground">{subtext}</span>}
                        {extraSwitchKey && extraSwitchLabel && (
                            <div className="flex items-center space-x-2 mt-2">
                                <Switch
                                    id={`extra-switch-${opId}`}
                                    checked={isExtraSwitchVisible}
                                    onCheckedChange={() => handleVisibilityChange(opId, extraSwitchKey)}
                                    className="h-4 w-7 [&>span]:h-3 [&>span]:w-3 [&>span]:data-[state=checked]:translate-x-3"
                                />
                                <Label htmlFor={`extra-switch-${opId}`} className="text-xs font-normal">
                                    {extraSwitchLabel}
                                </Label>
                            </div>
                        )}
                    </>
                 )}
            </div>
        );
    };


    return (
        <>
        <div className="space-y-6">
            <Card>
                <CardHeader className='flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4'>
                    <div>
                        <CardTitle className="text-2xl">
                            {globalCompactMode 
                                ? format(currentMonth, 'MMMM yyyy', { locale: it }) 
                                : 'Report Mensile Aggregato'}
                        </CardTitle>
                        <CardDescription>Visualizza i totali di tutti gli operatori per il mese selezionato.</CardDescription>
                    </div>
                     <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                        <Button variant="outline" onClick={handleDownloadPdf} disabled={isLoading || selectedOperatorIds.size === 0}>
                            <Download className="mr-2 h-4 w-4" /> Scarica PDF
                        </Button>
                        <Button onClick={handleOpenPrintPreview} disabled={isLoading || selectedOperatorIds.size === 0}>
                            <Printer className="mr-2 h-4 w-4" /> Stampa
                        </Button>
                         <Button variant="destructive" onClick={() => setIsCleanConfirmOpen(true)} disabled={isLoading || selectedOperatorIds.size === 0}>
                            <Trash2 className="mr-2 h-4 w-4" /> Pulisci Mese
                        </Button>
                    </div>
                </CardHeader>
                <CardContent>
                     <div className="flex items-center justify-between gap-2 p-2 border rounded-md mb-6 w-full md:w-auto">
                        <Button variant="outline" size="icon" onClick={() => handleMonthChange(-1)}>
                            <ChevronLeft className="h-4 w-4" />
                        </Button>
                        <h3 className="text-lg font-semibold text-center capitalize">{format(currentMonth, 'MMMM yyyy', { locale: it })}</h3>
                        <Button variant="outline" size="icon" onClick={() => handleMonthChange(1)}>
                            <ChevronRight className="h-4 w-4" />
                        </Button>
                    </div>
                    
                    {isLoading ? (
                         <div className="flex items-center justify-center h-64">
                            <Loader2 className="h-8 w-8 animate-spin text-primary" />
                        </div>
                    ) : operators.length === 0 ? (
                        <p className="text-center text-muted-foreground py-10">Nessun operatore trovato. Aggiungine uno dalla sezione "Gestione Operatori".</p>
                    ) : (
                        <>
                            <div className="flex flex-wrap items-center gap-4 mb-4 p-2 border rounded-md bg-muted/20">
                                <div className="flex items-center space-x-2">
                                    <Checkbox
                                        id="select-all"
                                        checked={selectedOperatorIds.size > 0 && selectedOperatorIds.size === operators.filter(op => !op.firstName.toLowerCase().includes('test') && !op.lastName.toLowerCase().includes('test')).length}
                                        onCheckedChange={(checked) => handleSelectAll(Boolean(checked))}
                                    />
                                    <Label htmlFor="select-all" className="font-semibold cursor-pointer">Seleziona Tutto</Label>
                                </div>
                                <Separator orientation="vertical" className="hidden sm:block h-6" />
                                <div className="flex items-center space-x-2">
                                    <Switch 
                                        id="global-compact" 
                                        checked={globalCompactMode} 
                                        onCheckedChange={setGlobalCompactMode} 
                                    />
                                    <Label htmlFor="global-compact" className="font-semibold cursor-pointer text-primary">Vista Sintetica Globale</Label>
                                </div>
                                {globalCompactMode && (
                                    <>
                                        <Separator orientation="vertical" className="hidden sm:block h-6" />
                                        <div className="flex items-center space-x-2">
                                            <Switch 
                                                id="show-anticipi-compact" 
                                                checked={showAnticipiInCompact} 
                                                onCheckedChange={setShowAnticipiInCompact} 
                                            />
                                            <Label htmlFor="show-anticipi-compact" className="font-semibold cursor-pointer text-xs sm:text-sm">
                                                Mostra Anticipi in Stampa
                                            </Label>
                                        </div>
                                    </>
                                )}
                            </div>
                            
                            <div className="space-y-4">
                                {operators.map(op => {
                                    const summary = summaries.get(op.id);
                                    const override = manualOverrides[op.id];
                                    const opVisibility = visibility[op.id] || { compactMode: false } as VisibilitySettings;
                                    const isCompact = globalCompactMode || opVisibility.compactMode;
                                    const totalDue = calculateTotalDue(op.id, op, summary, opVisibility);
                                    
                                    const finalFerieDays = override?.ferieDays !== undefined ? override.ferieDays : summary?.ferieDays ?? 0;
                                    const finalPermessoHours = override?.permessoHours !== undefined ? override.permessoHours : summary?.permessoHours ?? 0;
                                    const finalMalattiaDays = override?.malattiaDays !== undefined ? override.malattiaDays : summary?.malattiaDays ?? 0;
                                    const finalAbsenceDays = override?.absenceDays !== undefined ? override.absenceDays : summary?.absenceDays ?? 0;
                                    const finalOvertimeHours = override?.overtimeHours !== undefined ? override.overtimeHours : summary?.overtimeHours ?? 0;

                                    const festivitaCost = summary?.festivitaCost || 0;
                                    const ordinaryCost = override?.ordinaryCost !== undefined ? Number(override.ordinaryCost) : ((op.salaryType === 'fixed' 
                                        ? (op.fixedSalary || 0) 
                                        : (summary?.ordinaryHours || 0) * (op.hourlyRate || 0)) + festivitaCost);

                                    const overtimeCost = override?.overtimeCost !== undefined ? Number(override.overtimeCost) : (summary?.overtimeHours || 0) * (op.overtimeRate || 0);
                                    const ferieCost = override?.ferieCost !== undefined ? Number(override.ferieCost) : summary?.ferieCost || 0;
                                    const permessoCost = override?.permessoCost !== undefined ? Number(override.permessoCost) : summary?.permessoCost || 0;
                                    const malattiaCost = override?.malattiaCost !== undefined ? Number(override.malattiaCost) : summary?.malattiaCost || 0;
                                    
                                    const defaultOrdinaryWorkedDays = opVisibility.showWorkedHours && summary
                                        ? `${summary.ordinaryWorkedDays} (${summary.ordinaryHours}h)`
                                        : summary?.ordinaryWorkedDays || 0;
                                    const finalOrdinaryWorkedDays = override?.ordinaryWorkedDays !== undefined ? override.ordinaryWorkedDays : defaultOrdinaryWorkedDays;

                                    return (
                                        <Card key={op.id} className={cn(isCompact && "border-primary/20 bg-muted/10", Number(finalMalattiaDays) > 0 && "border-red-500/50")}>
                                            <CardHeader className={cn(isCompact && "py-3")}>
                                                <div className='flex justify-between items-start'>
                                                    <div className="flex items-center gap-4">
                                                        <Checkbox
                                                            id={`select-${op.id}`}
                                                            checked={selectedOperatorIds.has(op.id)}
                                                            onCheckedChange={(checked) => handleSelectOperator(op.id, Boolean(checked))}
                                                        />
                                                        <Link href={`/dashboard/operators/${op.id}/shifts?tab=report`}>
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <CardTitle className={cn("hover:underline text-lg", Number(finalMalattiaDays) > 0 && "text-red-600 dark:text-red-400")}>
                                                                    {op.firstName} {op.lastName}
                                                                </CardTitle>
                                                                {Number(finalMalattiaDays) > 0 && (
                                                                    <Badge variant="destructive" className="text-[11px] font-bold">
                                                                        🤒 Malattia: {finalMalattiaDays} gg
                                                                    </Badge>
                                                                )}
                                                            </div>
                                                            {!isCompact && <CardDescription>Codice: {op.username}</CardDescription>}
                                                        </Link>
                                                    </div>
                                                    <div className="flex items-center gap-4">
                                                        {!globalCompactMode && (
                                                            <div className="flex items-center gap-2">
                                                                <Label htmlFor={`compact-${op.id}`} className="text-xs text-muted-foreground whitespace-nowrap">Sintetica</Label>
                                                                <Switch
                                                                    id={`compact-${op.id}`}
                                                                    checked={opVisibility.compactMode}
                                                                    onCheckedChange={() => handleVisibilityChange(op.id, 'compactMode')}
                                                                    className="h-4 w-7 [&>span]:h-3 [&>span]:w-3 [&>span]:data-[state=checked]:translate-x-3"
                                                                />
                                                            </div>
                                                        )}
                                                        {manualOverrides[op.id] && (
                                                            <Button 
                                                                variant="outline" 
                                                                size="sm" 
                                                                className="h-8 text-xs text-orange-600 border-orange-200 hover:bg-orange-50"
                                                                onClick={() => handleResetOverrides(op.id)}
                                                            >
                                                                <Trash2 className="h-3 w-3 mr-1" /> Ripristina
                                                            </Button>
                                                        )}
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            className={cn(
                                                                "h-8 text-xs font-bold gap-1",
                                                                (override?.bonusAmount !== undefined && Number(override.bonusAmount) > 0)
                                                                    ? "border-emerald-500 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300"
                                                                    : "border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400"
                                                            )}
                                                            onClick={() => {
                                                                const currentBonus = override?.bonusAmount !== undefined ? override.bonusAmount : '';
                                                                setEditingTotal({ operatorId: op.id, type: 'bonusAmount', currentValue: currentBonus });
                                                                setTotalContent(String(currentBonus));
                                                            }}
                                                        >
                                                            <Plus className="h-3.5 w-3.5" />
                                                            {(override?.bonusAmount !== undefined && Number(override.bonusAmount) > 0)
                                                                ? `Bonus: € ${Number(override.bonusAmount).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                                                : 'Bonus'}
                                                        </Button>
                                                        {(() => {
                                                            const bonusAmount = (opVisibility.bonusAmount !== false && override?.bonusAmount !== undefined && override.bonusAmount !== '')
                                                                ? Number(override.bonusAmount)
                                                                : 0;
                                                            const finalTotalWithBonus = totalDue + bonusAmount;
                                                            return (
                                                                <div className="flex flex-col items-end gap-1">
                                                                    <div className='font-bold text-lg flex items-center gap-2'>
                                                                        <Euro className="h-5 w-5" />
                                                                        <span className={cn(override?.totalDueOverride !== undefined && "text-primary underline decoration-dotted")}>
                                                                            {finalTotalWithBonus.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                                        </span>
                                                                        <Button 
                                                                            variant="ghost" 
                                                                            size="icon" 
                                                                            className="h-6 w-6 ml-1" 
                                                                            onClick={() => {
                                                                                setEditingTotal({ operatorId: op.id, type: 'totalDueOverride', currentValue: totalDue });
                                                                                setTotalContent(String(totalDue));
                                                                            }}
                                                                        >
                                                                            <Pencil className="h-3 w-3" />
                                                                        </Button>
                                                                    </div>
                                                                    {!isCompact && (
                                                                        <div className="text-right">
                                                                            {bonusAmount > 0 ? (
                                                                                <div className="text-[11px] leading-tight space-y-0.5">
                                                                                    <span className="text-muted-foreground font-semibold block">
                                                                                        Totale dovuto: € {totalDue.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} + Bonus di € {bonusAmount.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                                                    </span>
                                                                                    <span className="text-emerald-700 dark:text-emerald-400 font-bold block">
                                                                                        Per un totale di: € {finalTotalWithBonus.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                                                    </span>
                                                                                </div>
                                                                            ) : (
                                                                                <span className="text-[10px] text-muted-foreground uppercase font-semibold block">Totale Dovuto</span>
                                                                            )}
                                                                            {((override?.anticipiAmount !== undefined ? Number(override.anticipiAmount) : (summary?.anticipiAmount || 0)) > 0) && (
                                                                                <span className="text-[10px] text-amber-700 dark:text-amber-400 font-semibold block">
                                                                                    (al netto di € {(override?.anticipiAmount !== undefined ? Number(override.anticipiAmount) : (summary?.anticipiAmount || 0)).toLocaleString('it-IT', { minimumFractionDigits: 2 })} di anticipi)
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            );
                                                        })()}
                                                    </div>
                                                </div>
                                            </CardHeader>
                                            {summary && !isCompact && (
                                                <CardContent className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 pt-2 text-sm">
                                                    <InfoCard opId={op.id} title="Giorni Ordinari Lavorati" value={finalOrdinaryWorkedDays} icon={Briefcase} visibilityKey="ordinaryWorkedDays" extraSwitchKey="showWorkedHours" extraSwitchLabel="Mostra Ore" editKey="ordinaryWorkedDays" currentRawValue={finalOrdinaryWorkedDays} />
                                                    <InfoCard opId={op.id} title={op.salaryType === 'fixed' ? 'Fisso Mensile' : 'Totale Ordinarie'} value={`${ordinaryCost.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}`} icon={Euro} visibilityKey="ordinaryCost" editKey="ordinaryCost" currentRawValue={ordinaryCost} />
                                                    <InfoCard opId={op.id} title="Ore Straordinarie" value={finalOvertimeHours} icon={Plus} visibilityKey="overtimeHours" editKey="overtimeHours" currentRawValue={finalOvertimeHours} />
                                                    <InfoCard opId={op.id} title="Totale Straordinari" value={`${overtimeCost.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}`} icon={Euro} visibilityKey="overtimeCost" editKey="overtimeCost" currentRawValue={overtimeCost} />
                                                    <InfoCard opId={op.id} title="Malattia (g)" value={finalMalattiaDays} icon={Stethoscope} visibilityKey="malattiaDays" editKey="malattiaDays" currentRawValue={finalMalattiaDays} />
                                                    <InfoCard opId={op.id} title="Totale Malattia" value={`${malattiaCost.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}`} icon={Euro} visibilityKey="malattiaCost" editKey="malattiaCost" currentRawValue={malattiaCost} />
                                                    
                                                    {!( (op.scheduleType === 'monthly' || op.scheduleType === 'weekly') && finalPermessoHours === 0) && (
                                                        <>
                                                            <InfoCard opId={op.id} title="Permessi (h)" value={finalPermessoHours} icon={UserCheck} visibilityKey="permessoHours" editKey="permessoHours" currentRawValue={finalPermessoHours} />
                                                            <InfoCard opId={op.id} title="Totale Permessi" value={`${permessoCost.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}`} icon={Euro} visibilityKey="permessoCost" editKey="permessoCost" currentRawValue={permessoCost} />
                                                        </>
                                                    )}
                                                    
                                                    <InfoCard opId={op.id} title="Ferie (g)" value={finalFerieDays} icon={Plane} visibilityKey="ferieDays" editKey="ferieDays" currentRawValue={finalFerieDays} />
                                                    <InfoCard opId={op.id} title="Totale Ferie" value={`${ferieCost.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}`} icon={Euro} visibilityKey="ferieCost" editKey="ferieCost" currentRawValue={ferieCost} />
                                                    <InfoCard opId={op.id} title="Assenze (g)" value={finalAbsenceDays} icon={AlertTriangle} visibilityKey="absenceDays" editKey="absenceDays" currentRawValue={finalAbsenceDays} />
                                                    
                                                    {((summary?.anticipiAmount || 0) > 0 || (override?.anticipiAmount !== undefined)) && (
                                                        <InfoCard 
                                                            opId={op.id} 
                                                            title="Anticipo Stipendio" 
                                                            value={`- ${((override?.anticipiAmount !== undefined ? Number(override.anticipiAmount) : (summary?.anticipiAmount || 0))).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}`} 
                                                            icon={Banknote} 
                                                            visibilityKey="anticipiAmount" 
                                                            editKey="anticipiAmount" 
                                                            currentRawValue={override?.anticipiAmount !== undefined ? override.anticipiAmount : (summary?.anticipiAmount || 0)} 
                                                        />
                                                    )}
                                                    {(override?.bonusAmount !== undefined && Number(override.bonusAmount) > 0) && (
                                                        <InfoCard 
                                                            opId={op.id} 
                                                            title="Bonus Mensile" 
                                                            value={`+ ${Number(override.bonusAmount).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}`} 
                                                            icon={Plus} 
                                                            visibilityKey="bonusAmount" 
                                                            editKey="bonusAmount" 
                                                            currentRawValue={override.bonusAmount} 
                                                        />
                                                    )}
                                                </CardContent>
                                            )}
                                        </Card>
                                    )
                                })}
                            </div>
                        </>
                    )}
                </CardContent>
            </Card>
        </div>

        <Dialog open={!!editingTotal} onOpenChange={(open) => !open && setEditingTotal(null)}>
            <DialogContent>
                 <DialogHeader>
                    <DialogTitle className='capitalize'>{getDialogTitleForType(editingTotal?.type)}</DialogTitle>
                     <DialogDescription>
                        Inserisci il valore totale che vuoi assegnare per questo mese. Questa modifica è permanente per questo mese.
                    </DialogDescription>
                </DialogHeader>
                <div className="py-4">
                    <Label htmlFor="total-content" className="capitalize">
                        {editingTotal?.type === 'totalDueOverride'
                            ? 'Nuovo Totale Dovuto (€)'
                            : editingTotal?.type === 'bonusAmount'
                            ? 'Importo Bonus (€) (lascia vuoto o 0 per rimuovere)'
                            : `Totale ${editingTotal?.type.replace('Days', ' (giorni)').replace('Hours', ' (ore)')}`}
                    </Label>
                    <Input
                        id="total-content"
                        type={editingTotal?.type.toLowerCase().includes('cost') || editingTotal?.type === 'totalDueOverride' || editingTotal?.type === 'bonusAmount' ? 'number' : 'text'}
                        value={totalContent}
                        onChange={(e) => setTotalContent(e.target.value)}
                        placeholder="Inserisci il valore..."
                    />
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => setEditingTotal(null)}>Annulla</Button>
                    <Button onClick={handleSaveTotal}>Salva Rettifica</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>

        <AlertDialog open={isCleanConfirmOpen} onOpenChange={setIsCleanConfirmOpen}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Sei assolutamente sicuro?</AlertDialogTitle>
                    <AlertDialogDescription>
                        Questa azione è irreversibile. Verranno eliminati TUTTI i dati (turni, richieste, note, etc.) per gli operatori selezionati nel mese di{' '}
                        <span className="font-bold">{currentMonth ? format(currentMonth, 'MMMM yyyy', { locale: it }) : ''}</span>.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Annulla</AlertDialogCancel>
                    <AlertDialogAction onClick={handleCleanMonth} disabled={isCleaning}>
                        {isCleaning ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Conferma e Pulisci
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
        </>
    );
};

export default MonthlyReportPage;
