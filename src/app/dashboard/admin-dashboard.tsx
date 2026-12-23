'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useFirestore } from '@/firebase';
import { collection, query, where, onSnapshot, Timestamp, deleteDoc, doc } from 'firebase/firestore';
import { Loader2, Users, User, RefreshCw, FileText, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { format, startOfDay } from 'date-fns';
import { syncMonthlyLeaveAccrual, roundLeaveValue, formatFerieHoursWithDays } from '@/lib/leave-balance';

type Operator = {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    workSchedule?: any;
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

type Timbratura = {
    id: string;
    type: 'entrata' | 'pausa' | 'fine_pausa' | 'uscita';
    timestamp: Timestamp;
    status: 'sospesa' | 'confermata' | 'rifiutata';
    shiftId?: string;
};

type Shift = {
    id: string;
    status: 'in_sospeso' | 'in_corso' | 'confermato' | 'rifiutato';
    events: Timbratura[];
}

type PendingCounts = {
    shifts: number;
    leaves: number;
    overtime: number;
}

export function AdminDashboard() {
    const firestore = useFirestore();
    const [operators, setOperators] = useState<Operator[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [pendingCounts, setPendingCounts] = useState<Record<string, PendingCounts>>({});
    const [lastRefresh, setLastRefresh] = useState(Date.now());

    const forceRefresh = () => {
        setPendingCounts({});
        setLastRefresh(Date.now());
    };

    useEffect(() => {
        if (!firestore) {
            setIsLoading(false);
            return;
        }

        setIsLoading(true);
        const operatorsQuery = query(collection(firestore, 'app-users'), where('role', '==', 'operator'));
        
        const unsubscribeOperators = onSnapshot(operatorsQuery, (snapshot) => {
            const usersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Operator));
            usersData.sort((a, b) => (a.firstName + a.lastName).localeCompare(b.firstName + b.lastName, undefined, { numeric: true }));
            setOperators(usersData);
            setIsLoading(false);
            usersData.forEach(op => {
                syncMonthlyLeaveAccrual(firestore, op).catch(err => console.error('Accrual sync error:', err));
            });
        }, (error) => {
            console.error("Error fetching operators:", error);
            setIsLoading(false);
        });

        return () => unsubscribeOperators();
    }, [firestore, lastRefresh]);

    useEffect(() => {
        if (!firestore || operators.length === 0) {
            return;
        }
        
        const unsubscribers: (() => void)[] = [];

        operators.forEach(op => {
            // --- Listener for Shifts (Timbrature) ---
            const shiftsQuery = query(collection(firestore, `app-users/${op.id}/timbrature`), where('status', '==', 'sospesa'));
            const unsubShifts = onSnapshot(shiftsQuery, (shiftSnapshot) => {
                const pendingDays = new Set(shiftSnapshot.docs.map(d => {
                    const data = d.data() as Timbratura;
                    if (data.timestamp?.toDate) {
                       return format(data.timestamp.toDate(), 'yyyy-MM-dd');
                    }
                    return null;
                }).filter(Boolean));

                setPendingCounts(prev => ({
                    ...prev,
                    [op.id]: { ...(prev[op.id] || {shifts: 0, leaves: 0, overtime: 0}), shifts: pendingDays.size }
                }));
            });
            unsubscribers.push(unsubShifts);

            // --- Listener for Leave Requests ---
            const leavesQuery = query(collection(firestore, `app-users/${op.id}/requests`), where('status', '==', 'in_attesa'));
            const unsubLeaves = onSnapshot(leavesQuery, (leaveSnapshot) => {
                const todayStart = startOfDay(new Date());
                let validPendingCount = 0;
                leaveSnapshot.docs.forEach(d => {
                    const data = d.data() as any;
                    const reqDate = data.startDate?.toDate ? startOfDay(data.startDate.toDate()) : null;
                    const isPrematureHoliday = (data.type === 'festivita' || d.id.startsWith('festivita_')) && reqDate && reqDate >= todayStart;
                    const isPrematureAbsence = d.id.startsWith('assenza_') && reqDate && reqDate >= todayStart;
                    if (isPrematureHoliday) {
                        if (d.id.startsWith('festivita_')) {
                            deleteDoc(doc(firestore, `app-users/${op.id}/requests`, d.id)).catch(() => {});
                        }
                        return;
                    }
                    if (isPrematureAbsence) {
                        deleteDoc(doc(firestore, `app-users/${op.id}/requests`, d.id)).catch(() => {});
                        return;
                    }
                    validPendingCount++;
                });
                setPendingCounts(prev => ({
                    ...prev,
                    [op.id]: { ...(prev[op.id] || {shifts: 0, leaves: 0, overtime: 0}), leaves: validPendingCount }
                }));
            });
            unsubscribers.push(unsubLeaves);

            // --- Listener for Overtime Shifts ---
            const overtimeQuery = query(collection(firestore, `app-users/${op.id}/straordinari`), where('status', 'in', ['in_attesa_di_approvazione', 'in_corso']));
            const unsubOvertime = onSnapshot(overtimeQuery, (overtimeSnapshot) => {
                setPendingCounts(prev => ({
                    ...prev,
                    [op.id]: { ...(prev[op.id] || {shifts: 0, leaves: 0, overtime: 0}), overtime: overtimeSnapshot.size }
                }));
            });
            unsubscribers.push(unsubOvertime);
        });

        // Cleanup all listeners on component unmount or when dependencies change
        return () => {
            unsubscribers.forEach(unsub => unsub());
        };

    }, [firestore, operators]);
    
    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <div className='flex items-center justify-between'>
                        <div className="flex items-center gap-3">
                           <Users className="h-6 w-6 text-primary" />
                           <CardTitle className="text-2xl">Accesso Rapido Operatori</CardTitle>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button variant="outline" size="icon" onClick={forceRefresh}>
                                <RefreshCw className="h-4 w-4" />
                                <span className="sr-only">Azzera Notifiche</span>
                            </Button>
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    {isLoading ? (
                        <div className="flex items-center justify-center h-24">
                            <Loader2 className="h-8 w-8 animate-spin text-primary" />
                        </div>
                    ) : operators.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                            {operators.map(operator => {
                                const pending = pendingCounts[operator.id];
                                const totalPending = (pending?.shifts || 0) + (pending?.leaves || 0) + (pending?.overtime || 0);
                                return (
                                <Link key={operator.id} href={`/dashboard/operators/${operator.id}/shifts`} passHref>
                                    <Button variant="outline" className="w-full min-h-[5.25rem] h-auto justify-start p-3.5 text-left relative">
                                        <div className='flex items-center gap-3 w-full'>
                                            <User className='h-5 w-5 flex-shrink-0'/>
                                            <div className="flex flex-col min-w-0 flex-1">
                                                <span className='truncate font-semibold'>{`${operator.firstName} ${operator.lastName}`}</span>
                                                <span className='text-xs text-muted-foreground truncate'>Codice: {operator.username}</span>
                                                <div className="flex flex-wrap items-center gap-1 mt-1" title={operator.leaveBalancePeriod ? `Aggiornato da busta paga: ${operator.leaveBalancePeriod}` : undefined}>
                                                    <span className="inline-flex items-center rounded bg-rose-500/10 text-rose-700 dark:text-rose-300 px-1.5 py-0.5 text-[10px] font-semibold">
                                                        Ferie: {formatFerieHoursWithDays(operator.ferieBalance || 0, operator)}
                                                    </span>
                                                    <span className="inline-flex items-center rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 text-[10px] font-semibold">
                                                        Ex.Fest.: {roundLeaveValue(operator.permessiBalance || 0)} h
                                                    </span>
                                                    <span className="inline-flex items-center rounded bg-blue-500/10 text-blue-700 dark:text-blue-300 px-1.5 py-0.5 text-[10px] font-semibold">
                                                        ROL/PAR: {roundLeaveValue(operator.rolBalance || 0)} h
                                                    </span>
                                                    <span className="inline-flex items-center rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 text-[10px] font-semibold">
                                                        Banca Ore: {roundLeaveValue(operator.bancaOreBalance || 0)} h
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                         {totalPending > 0 && (
                                            <Badge variant="destructive" className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full p-0">
                                                {totalPending > 9 ? '9+' : totalPending}
                                            </Badge>
                                        )}
                                    </Button>
                                </Link>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="text-center p-8 text-muted-foreground">
                            <p>Nessun operatore trovato.</p>
                            <p className='text-sm mt-2'>Puoi aggiungere nuovi operatori dalla sezione "Gestione Operatori" nel menu.</p>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}