'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useFirestore } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import {
  collection,
  getDocs,
  getCountFromServer,
  query,
  where,
  Timestamp,
  writeBatch,
  documentId,
  type Firestore,
  type DocumentReference,
} from 'firebase/firestore';
import {
  Cloud,
  RefreshCw,
  Trash2,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Loader2,
  ShieldCheck,
  Database,
  BellOff,
} from 'lucide-react';

const PROJECT_ID = 'studio-9716245358-f94b8';
const FREE_STORAGE_MIB = 1024; // 1 GiB
const NOTIF_RETENTION_DAYS = 30;
const AUTO_PRUNE_DATE_KEY = 'gc_auto_prune_notifications_date';
const AUTO_PRUNE_INFO_KEY = 'gc_auto_prune_notifications_info';

interface AutoPruneInfo {
  date: string;
  deletedCount: number;
  ranAt: string;
}

interface CloudStats {
  operatorsCount: number;
  timbratureCount: number;
  requestsCount: number;
  straordinariCount: number;
  notificationsCount: number;
  oldNotificationsCount: number;
  dailyNotesCount: number;
  monthlyOverridesCount: number;
  reportsOverridesCount: number;
  settingsCount: number;
  scheduledNotificationsCount: number;
  totalDocs: number;
  estimatedKB: number;
  updatedAt: Date;
}

interface YearCounts {
  year: number;
  timbrature: number;
  requests: number;
  straordinari: number;
  dailyNotes: number;
  monthlyOverrides: number;
  reportsOverrides: number;
  total: number;
}

function getTodayYMD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCutoffTimestamp(days: number): Timestamp {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return Timestamp.fromDate(cutoff);
}

async function deleteRefsInBatches(firestore: Firestore, refs: DocumentReference[]): Promise<number> {
  if (refs.length === 0) return 0;
  const CHUNK_SIZE = 400;
  let deleted = 0;
  for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
    const chunk = refs.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(firestore);
    chunk.forEach((ref) => batch.delete(ref));
    await batch.commit();
    deleted += chunk.length;
  }
  return deleted;
}

/**
 * Pulisce le notifiche operatore (`app-users/{id}/user-notifications`) più vecchie di `days` giorni.
 * Non tocca mai account operatore, saldi ferie/permessi, timbrature o impostazioni.
 */
export async function pruneOldOperatorNotifications(
  firestore: Firestore,
  days: number = NOTIF_RETENTION_DAYS
): Promise<number> {
  const cutoffTs = getCutoffTimestamp(days);
  const usersSnap = await getDocs(collection(firestore, 'app-users'));
  const refsToDelete: DocumentReference[] = [];

  await Promise.all(
    usersSnap.docs.map(async (userDoc) => {
      try {
        const q = query(
          collection(firestore, `app-users/${userDoc.id}/user-notifications`),
          where('createdAt', '<', cutoffTs)
        );
        const snap = await getDocs(q);
        snap.docs.forEach((d) => refsToDelete.push(d.ref));
      } catch (err) {
        console.warn(`Impossibile leggere vecchie notifiche per ${userDoc.id}:`, err);
      }
    })
  );

  const deletedCount = await deleteRefsInBatches(firestore, refsToDelete);

  if (typeof window !== 'undefined') {
    const today = getTodayYMD();
    localStorage.setItem(AUTO_PRUNE_DATE_KEY, today);
    const info: AutoPruneInfo = {
      date: today,
      deletedCount,
      ranAt: new Date().toISOString(),
    };
    localStorage.setItem(AUTO_PRUNE_INFO_KEY, JSON.stringify(info));
  }

  return deletedCount;
}

let inFlightAutoPrune = false;

/**
 * Esegue la pulizia automatica delle notifiche vecchie (>30 gg) al massimo una volta al giorno
 * quando l'amministratore apre l'app. Zero servizi a pagamento e zero impatto sulle letture.
 */
export async function runDailyNotificationAutoPruneIfNeeded(firestore: Firestore): Promise<number> {
  if (typeof window === 'undefined' || inFlightAutoPrune) return 0;
  const today = getTodayYMD();
  if (localStorage.getItem(AUTO_PRUNE_DATE_KEY) === today) return 0;

  inFlightAutoPrune = true;
  try {
    return await pruneOldOperatorNotifications(firestore, NOTIF_RETENTION_DAYS);
  } catch (err) {
    console.warn('Pulizia automatica notifiche saltata:', err);
    return 0;
  } finally {
    inFlightAutoPrune = false;
  }
}

function formatStorageSize(kb: number): string {
  if (kb >= 1024) {
    return `${(kb / 1024).toFixed(2)} MB`;
  }
  return `${Math.round(kb)} KB`;
}

interface CloudStorageMonitorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CloudStorageMonitorDialog({ open, onOpenChange }: CloudStorageMonitorDialogProps) {
  const firestore = useFirestore();
  const { toast } = useToast();

  const currentYear = new Date().getFullYear();
  const availableYears = Array.from({ length: 21 }, (_, idx) => 2020 + idx); // 2020..2040

  const [stats, setStats] = useState<CloudStats | null>(null);
  const [isLoadingStats, setIsLoadingStats] = useState(false);
  const [isPruningNotifs, setIsPruningNotifs] = useState(false);
  const [lastAutoPrune, setLastAutoPrune] = useState<AutoPruneInfo | null>(null);

  // Pulizia Anno state
  const [selectedPurgeYear, setSelectedPurgeYear] = useState<string>(String(currentYear - 1 >= 2024 ? currentYear - 1 : currentYear));
  const [yearCounts, setYearCounts] = useState<YearCounts | null>(null);
  const [isCountingYear, setIsCountingYear] = useState(false);
  const [showPurgeConfirm, setShowPurgeConfirm] = useState(false);
  const [confirmYearInput, setConfirmYearInput] = useState('');
  const [isPurgingYear, setIsPurgingYear] = useState(false);

  const loadAutoPruneInfo = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(AUTO_PRUNE_INFO_KEY);
      if (raw) setLastAutoPrune(JSON.parse(raw));
    } catch {
      setLastAutoPrune(null);
    }
  }, []);

  const fetchCloudStats = useCallback(async () => {
    if (!firestore) return;
    setIsLoadingStats(true);
    try {
      const usersSnap = await getDocs(collection(firestore, 'app-users'));
      const userIds = usersSnap.docs.map((d) => d.id);
      const cutoffTs = getCutoffTimestamp(NOTIF_RETENTION_DAYS);

      const safeCount = async (qRef: any): Promise<number> => {
        try {
          const snap = await getCountFromServer(qRef);
          return snap.data().count;
        } catch {
          return 0;
        }
      };

      const [
        reportsOverridesCount,
        settingsCount,
        scheduledNotificationsCount,
        perUserResults,
      ] = await Promise.all([
        safeCount(collection(firestore, 'reports')),
        safeCount(collection(firestore, 'settings')),
        safeCount(collection(firestore, 'scheduled-notifications')),
        Promise.all(
          userIds.map(async (uid) => {
            const [timb, reqs, straord, notifs, oldNotifs, notes, overrides] = await Promise.all([
              safeCount(collection(firestore, `app-users/${uid}/timbrature`)),
              safeCount(collection(firestore, `app-users/${uid}/requests`)),
              safeCount(collection(firestore, `app-users/${uid}/straordinari`)),
              safeCount(collection(firestore, `app-users/${uid}/user-notifications`)),
              safeCount(
                query(
                  collection(firestore, `app-users/${uid}/user-notifications`),
                  where('createdAt', '<', cutoffTs)
                )
              ),
              safeCount(collection(firestore, `app-users/${uid}/daily-notes`)),
              safeCount(collection(firestore, `app-users/${uid}/monthly-overrides`)),
            ]);
            return { timb, reqs, straord, notifs, oldNotifs, notes, overrides };
          })
        ),
      ]);

      const totals = perUserResults.reduce(
        (acc, r) => ({
          timb: acc.timb + r.timb,
          reqs: acc.reqs + r.reqs,
          straord: acc.straord + r.straord,
          notifs: acc.notifs + r.notifs,
          oldNotifs: acc.oldNotifs + r.oldNotifs,
          notes: acc.notes + r.notes,
          overrides: acc.overrides + r.overrides,
        }),
        { timb: 0, reqs: 0, straord: 0, notifs: 0, oldNotifs: 0, notes: 0, overrides: 0 }
      );

      const operatorsCount = userIds.length;
      const totalDocs =
        operatorsCount +
        totals.timb +
        totals.reqs +
        totals.straord +
        totals.notifs +
        totals.notes +
        totals.overrides +
        reportsOverridesCount +
        settingsCount +
        scheduledNotificationsCount;

      // Stima conservativa peso Firestore (inclusi metadati e indici per documento)
      const estimatedKB =
        operatorsCount * 3.0 +
        totals.timb * 0.65 +
        totals.reqs * 0.8 +
        totals.straord * 0.8 +
        totals.notifs * 0.7 +
        totals.notes * 0.6 +
        totals.overrides * 1.2 +
        reportsOverridesCount * 4.0 +
        settingsCount * 3.0 +
        scheduledNotificationsCount * 0.7;

      setStats({
        operatorsCount,
        timbratureCount: totals.timb,
        requestsCount: totals.reqs,
        straordinariCount: totals.straord,
        notificationsCount: totals.notifs,
        oldNotificationsCount: totals.oldNotifs,
        dailyNotesCount: totals.notes,
        monthlyOverridesCount: totals.overrides,
        reportsOverridesCount,
        settingsCount,
        scheduledNotificationsCount,
        totalDocs,
        estimatedKB,
        updatedAt: new Date(),
      });
      loadAutoPruneInfo();
    } catch (err) {
      console.error('Errore lettura statistiche Spazio Cloud:', err);
      toast({
        variant: 'destructive',
        title: 'Errore caricamento',
        description: 'Impossibile leggere lo stato attuale di Firestore.',
      });
    } finally {
      setIsLoadingStats(false);
    }
  }, [firestore, loadAutoPruneInfo, toast]);

  const countYearRecords = useCallback(
    async (yrStr: string) => {
      if (!firestore) return;
      const yr = parseInt(yrStr, 10);
      if (Number.isNaN(yr)) return;
      setIsCountingYear(true);
      try {
        const startTs = Timestamp.fromDate(new Date(yr, 0, 1, 0, 0, 0, 0));
        const endTs = Timestamp.fromDate(new Date(yr, 11, 31, 23, 59, 59, 999));

        const usersSnap = await getDocs(collection(firestore, 'app-users'));
        const userIds = usersSnap.docs.map((d) => d.id);

        const safeCount = async (qRef: any): Promise<number> => {
          try {
            const snap = await getCountFromServer(qRef);
            return snap.data().count;
          } catch {
            return 0;
          }
        };

        const [reportsOverrides, perUser] = await Promise.all([
          safeCount(
            query(
              collection(firestore, 'reports'),
              where(documentId(), '>=', `foglio-presenze-overrides-${yr}-01`),
              where(documentId(), '<=', `foglio-presenze-overrides-${yr}-12`)
            )
          ),
          Promise.all(
            userIds.map(async (uid) => {
              const [timb, reqs, straord, notes, overrides] = await Promise.all([
                safeCount(
                  query(
                    collection(firestore, `app-users/${uid}/timbrature`),
                    where('timestamp', '>=', startTs),
                    where('timestamp', '<=', endTs)
                  )
                ),
                safeCount(
                  query(
                    collection(firestore, `app-users/${uid}/requests`),
                    where('startDate', '>=', startTs),
                    where('startDate', '<=', endTs)
                  )
                ),
                safeCount(
                  query(
                    collection(firestore, `app-users/${uid}/straordinari`),
                    where('date', '>=', startTs),
                    where('date', '<=', endTs)
                  )
                ),
                safeCount(
                  query(
                    collection(firestore, `app-users/${uid}/daily-notes`),
                    where(documentId(), '>=', `${yr}-01-01`),
                    where(documentId(), '<=', `${yr}-12-31`)
                  )
                ),
                safeCount(
                  query(
                    collection(firestore, `app-users/${uid}/monthly-overrides`),
                    where(documentId(), '>=', `${yr}-01`),
                    where(documentId(), '<=', `${yr}-12`)
                  )
                ),
              ]);
              return { timb, reqs, straord, notes, overrides };
            })
          ),
        ]);

        const summed = perUser.reduce(
          (acc, r) => ({
            timb: acc.timb + r.timb,
            reqs: acc.reqs + r.reqs,
            straord: acc.straord + r.straord,
            notes: acc.notes + r.notes,
            overrides: acc.overrides + r.overrides,
          }),
          { timb: 0, reqs: 0, straord: 0, notes: 0, overrides: 0 }
        );

        const total =
          summed.timb +
          summed.reqs +
          summed.straord +
          summed.notes +
          summed.overrides +
          reportsOverrides;

        setYearCounts({
          year: yr,
          timbrature: summed.timb,
          requests: summed.reqs,
          straordinari: summed.straord,
          dailyNotes: summed.notes,
          monthlyOverrides: summed.overrides,
          reportsOverrides,
          total,
        });
      } catch (err) {
        console.error('Errore conteggio anno:', err);
      } finally {
        setIsCountingYear(false);
      }
    },
    [firestore]
  );

  useEffect(() => {
    if (open && firestore) {
      fetchCloudStats();
      countYearRecords(selectedPurgeYear);
      setShowPurgeConfirm(false);
      setConfirmYearInput('');
    }
  }, [open, firestore, fetchCloudStats, countYearRecords, selectedPurgeYear]);

  const handleManualPruneNotifications = async () => {
    if (!firestore) return;
    setIsPruningNotifs(true);
    try {
      const deleted = await pruneOldOperatorNotifications(firestore, NOTIF_RETENTION_DAYS);
      toast({
        title: deleted > 0 ? 'Pulizia Notifiche Completata' : 'Archivio già pulito',
        description:
          deleted > 0
            ? `Eliminate ${deleted} notifiche operatore più vecchie di ${NOTIF_RETENTION_DAYS} giorni.`
            : `Nessuna notifica più vecchia di ${NOTIF_RETENTION_DAYS} giorni da rimuovere.`,
      });
      await fetchCloudStats();
    } catch (err) {
      console.error('Errore pulizia notifiche:', err);
      toast({
        variant: 'destructive',
        title: 'Errore pulizia',
        description: 'Si è verificato un errore durante la pulizia delle notifiche.',
      });
    } finally {
      setIsPruningNotifs(false);
    }
  };

  const handlePurgeYear = async () => {
    if (!firestore) return;
    const yr = parseInt(selectedPurgeYear, 10);
    if (confirmYearInput.trim() !== String(yr)) {
      toast({
        variant: 'destructive',
        title: 'Anno non corrispondente',
        description: `Digita esattamente ${yr} per confermare l'eliminazione.`,
      });
      return;
    }

    setIsPurgingYear(true);
    try {
      const startTs = Timestamp.fromDate(new Date(yr, 0, 1, 0, 0, 0, 0));
      const endTs = Timestamp.fromDate(new Date(yr, 11, 31, 23, 59, 59, 999));

      const usersSnap = await getDocs(collection(firestore, 'app-users'));
      const refsToDelete: DocumentReference[] = [];

      // Override foglio presenze dell'anno
      const reportsSnap = await getDocs(
        query(
          collection(firestore, 'reports'),
          where(documentId(), '>=', `foglio-presenze-overrides-${yr}-01`),
          where(documentId(), '<=', `foglio-presenze-overrides-${yr}-12`)
        )
      );
      reportsSnap.docs.forEach((d) => refsToDelete.push(d.ref));

      // Sottocollezioni operative per ogni operatore (MAI tocca il documento operatore!)
      await Promise.all(
        usersSnap.docs.map(async (uDoc) => {
          const uid = uDoc.id;
          const [timbSnap, reqSnap, straordSnap, notesSnap, overridesSnap] = await Promise.all([
            getDocs(
              query(
                collection(firestore, `app-users/${uid}/timbrature`),
                where('timestamp', '>=', startTs),
                where('timestamp', '<=', endTs)
              )
            ),
            getDocs(
              query(
                collection(firestore, `app-users/${uid}/requests`),
                where('startDate', '>=', startTs),
                where('startDate', '<=', endTs)
              )
            ),
            getDocs(
              query(
                collection(firestore, `app-users/${uid}/straordinari`),
                where('date', '>=', startTs),
                where('date', '<=', endTs)
              )
            ),
            getDocs(
              query(
                collection(firestore, `app-users/${uid}/daily-notes`),
                where(documentId(), '>=', `${yr}-01-01`),
                where(documentId(), '<=', `${yr}-12-31`)
              )
            ),
            getDocs(
              query(
                collection(firestore, `app-users/${uid}/monthly-overrides`),
                where(documentId(), '>=', `${yr}-01`),
                where(documentId(), '<=', `${yr}-12`)
              )
            ),
          ]);

          timbSnap.docs.forEach((d) => refsToDelete.push(d.ref));
          reqSnap.docs.forEach((d) => refsToDelete.push(d.ref));
          straordSnap.docs.forEach((d) => refsToDelete.push(d.ref));
          notesSnap.docs.forEach((d) => refsToDelete.push(d.ref));
          overridesSnap.docs.forEach((d) => refsToDelete.push(d.ref));
        })
      );

      const deleted = await deleteRefsInBatches(firestore, refsToDelete);

      toast({
        title: `Pulizia Anno ${yr} Completata`,
        description: `Eliminati ${deleted} record storici dell'anno ${yr}. Operatori, saldi e impostazioni sono rimasti intatti.`,
      });

      setShowPurgeConfirm(false);
      setConfirmYearInput('');
      await Promise.all([fetchCloudStats(), countYearRecords(String(yr))]);
    } catch (err) {
      console.error('Errore pulizia anno:', err);
      toast({
        variant: 'destructive',
        title: 'Errore pulizia anno',
        description: 'Non è stato possibile completare la pulizia dei dati annuali.',
      });
    } finally {
      setIsPurgingYear(false);
    }
  };

  const estimatedMiB = stats ? stats.estimatedKB / 1024 : 0;
  const usagePercent = Math.min(100, (estimatedMiB / FREE_STORAGE_MIB) * 100);
  const statusColor =
    usagePercent >= 80
      ? 'text-red-600 dark:text-red-400'
      : usagePercent >= 50
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-emerald-600 dark:text-emerald-400';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 pr-6">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Cloud className="h-5 w-5 text-primary" />
              Spazio Cloud &amp; Pulizia — Green &amp; Clean
            </DialogTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                fetchCloudStats();
                countYearRecords(selectedPurgeYear);
              }}
              disabled={isLoadingStats}
              className="gap-1.5 h-8"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingStats ? 'animate-spin' : ''}`} />
              Aggiorna
            </Button>
          </div>
          <DialogDescription>
            Monitoraggio live a consumo zero del database Firestore ({PROJECT_ID}) rispetto alla fascia gratuita Firebase.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Card 1: Riepilogo Spazio vs 1 GiB Gratuito */}
          <div className="rounded-xl border bg-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-primary" />
                <span className="font-semibold text-sm">Spazio Database Stimato (Fascia Gratuita)</span>
              </div>
              <Badge
                variant="outline"
                className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {usagePercent < 50 ? 'Nella soglia gratuita' : 'Monitorare spazio'}
              </Badge>
            </div>

            {isLoadingStats && !stats ? (
              <div className="flex items-center justify-center py-6 gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Conteggio live in corso...
              </div>
            ) : stats ? (
              <>
                <div className="flex items-baseline justify-between">
                  <div className="flex items-baseline gap-2">
                    <span className={`text-2xl font-bold ${statusColor}`}>
                      {formatStorageSize(stats.estimatedKB)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      su 1.024 MB (1 GiB gratis) • {stats.totalDocs.toLocaleString('it-IT')} documenti totali
                    </span>
                  </div>
                  <span className="text-xs font-mono text-muted-foreground">
                    {usagePercent < 0.1 ? '< 0,1%' : `${usagePercent.toFixed(1)}%`}
                  </span>
                </div>
                <Progress value={Math.max(usagePercent, 1)} className="h-2" />
                <div className="text-[11px] text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 pt-1">
                  <span>Gratis ogni giorno: <strong>50.000 letture</strong></span>
                  <span>• <strong>20.000 scritture</strong></span>
                  <span>• <strong>20.000 eliminazioni</strong></span>
                  <span>• <strong>10 GiB/mese</strong> traffico</span>
                </div>
              </>
            ) : null}
          </div>

          {/* Card 2: Dettaglio Collezioni Live */}
          {stats && (
            <div className="rounded-xl border bg-muted/20 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Dettaglio Collezioni Firestore
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Aggiornato: {stats.updatedAt.toLocaleTimeString('it-IT')}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg border bg-background p-2.5">
                  <p className="text-muted-foreground">Timbrature</p>
                  <p className="text-base font-bold">{stats.timbratureCount.toLocaleString('it-IT')}</p>
                </div>
                <div className="rounded-lg border bg-background p-2.5">
                  <p className="text-muted-foreground">Richieste Ferie/Perm.</p>
                  <p className="text-base font-bold">{stats.requestsCount.toLocaleString('it-IT')}</p>
                </div>
                <div className="rounded-lg border bg-background p-2.5">
                  <p className="text-muted-foreground">Straordinari</p>
                  <p className="text-base font-bold">{stats.straordinariCount.toLocaleString('it-IT')}</p>
                </div>
                <div className="rounded-lg border bg-background p-2.5">
                  <p className="text-muted-foreground">Notifiche Operatori</p>
                  <div className="flex items-baseline gap-1.5">
                    <p className="text-base font-bold">{stats.notificationsCount.toLocaleString('it-IT')}</p>
                    {stats.oldNotificationsCount > 0 && (
                      <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                        ({stats.oldNotificationsCount} &gt;30gg)
                      </span>
                    )}
                  </div>
                </div>
                <div className="rounded-lg border bg-background p-2.5">
                  <p className="text-muted-foreground">Note / Override Mese</p>
                  <p className="text-base font-bold">
                    {(stats.dailyNotesCount + stats.monthlyOverridesCount + stats.reportsOverridesCount).toLocaleString('it-IT')}
                  </p>
                </div>
                <div className="rounded-lg border bg-background p-2.5">
                  <p className="text-muted-foreground">Account &amp; Impostaz.</p>
                  <p className="text-base font-bold">
                    {(stats.operatorsCount + stats.settingsCount).toLocaleString('it-IT')}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Card 3: Pulizia Automatica & Manuale Notifiche Operatori (>30 giorni) */}
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 flex-1 min-w-[220px]">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="font-semibold text-sm">Pulizia Automatica Notifiche (&gt; {NOTIF_RETENTION_DAYS} giorni)</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Attiva in automatico 1 volta al giorno all&apos;accesso Admin: rimuove solo lo storico delle vecchie notifiche inviate agli operatori più vecchie di {NOTIF_RETENTION_DAYS} giorni.
                </p>
                {lastAutoPrune && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                    Ultima verifica: {new Date(lastAutoPrune.ranAt).toLocaleString('it-IT')} ({lastAutoPrune.deletedCount} rimosse)
                  </p>
                )}
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={handleManualPruneNotifications}
                disabled={isPruningNotifs}
                className="gap-1.5 border-emerald-500/40 hover:bg-emerald-500/10 shrink-0"
              >
                {isPruningNotifs ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <BellOff className="h-3.5 w-3.5" />
                )}
                Pulisci Ora {stats && stats.oldNotificationsCount > 0 ? `(${stats.oldNotificationsCount})` : ''}
              </Button>
            </div>
          </div>

          {/* Card 4: Pulizia Anno Storico (Doppia Conferma) */}
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 space-y-3">
            <div className="flex items-start gap-2">
              <Trash2 className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-sm text-destructive">Pulizia Anno (Storico Presenze e Turni)</p>
                <p className="text-xs text-muted-foreground">
                  Elimina timbrature, richieste, straordinari, note giornaliere e override del foglio presenze per un anno concluso.
                </p>
                <p className="text-[11px] text-foreground/80 flex items-center gap-1 font-medium">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  NON elimina mai gli operatori, i codici di accesso, i saldi ferie/permessi o le impostazioni.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Label htmlFor="gc-purge-year" className="text-xs font-medium whitespace-nowrap">
                  Anno da pulire:
                </Label>
                <Select
                  value={selectedPurgeYear}
                  onValueChange={(val) => {
                    setSelectedPurgeYear(val);
                    setShowPurgeConfirm(false);
                    setConfirmYearInput('');
                  }}
                >
                  <SelectTrigger id="gc-purge-year" className="w-[110px] h-8 text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {availableYears.map((y) => (
                      <SelectItem key={y} value={String(y)}>
                        {y}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="text-xs text-muted-foreground flex-1 min-w-[180px]">
                {isCountingYear ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Conteggio record {selectedPurgeYear}...
                  </span>
                ) : yearCounts ? (
                  yearCounts.total > 0 ? (
                    <span>
                      Trovati <strong>{yearCounts.total}</strong> record ({yearCounts.timbrature} timbrature,{' '}
                      {yearCounts.requests} richieste, {yearCounts.straordinari} straord.,{' '}
                      {yearCounts.dailyNotes + yearCounts.monthlyOverrides + yearCounts.reportsOverrides} note/override)
                    </span>
                  ) : (
                    <span>Nessun record presente per l&apos;anno {selectedPurgeYear}.</span>
                  )
                ) : null}
              </div>

              {!showPurgeConfirm && (
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={isCountingYear || !yearCounts || yearCounts.total === 0}
                  onClick={() => {
                    setShowPurgeConfirm(true);
                    setConfirmYearInput('');
                  }}
                  className="h-8 gap-1.5"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Pulisci Anno {selectedPurgeYear}
                </Button>
              )}
            </div>

            {showPurgeConfirm && yearCounts && yearCounts.total > 0 && (
              <div className="rounded-lg border border-destructive/50 bg-background p-3 space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-destructive font-medium">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    Azione irreversibile: verranno eliminati definitivamente <strong>{yearCounts.total}</strong> record
                    dell&apos;anno <strong>{selectedPurgeYear}</strong>. Digita <strong>{selectedPurgeYear}</strong> per confermare:
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={confirmYearInput}
                    onChange={(e) => setConfirmYearInput(e.target.value)}
                    placeholder={`Digita ${selectedPurgeYear}`}
                    className="h-8 w-36 text-xs font-mono"
                    disabled={isPurgingYear}
                  />
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={isPurgingYear || confirmYearInput.trim() !== selectedPurgeYear}
                    onClick={handlePurgeYear}
                    className="h-8 gap-1.5"
                  >
                    {isPurgingYear ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                    Conferma Eliminazione {selectedPurgeYear}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isPurgingYear}
                    onClick={() => {
                      setShowPurgeConfirm(false);
                      setConfirmYearInput('');
                    }}
                    className="h-8"
                  >
                    Annulla
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Link diretti Console */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t">
            <div className="flex flex-wrap gap-2">
              <a
                href={`https://console.firebase.google.com/project/${PROJECT_ID}/firestore/databases/-default-/usage?authuser=franz984.marino@gmail.com`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs">
                  <ExternalLink className="h-3.5 w-3.5" />
                  Utilizzo Firestore
                </Button>
              </a>
              <a
                href="https://console.cloud.google.com/billing?authuser=franz984.marino@gmail.com"
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs">
                  <ExternalLink className="h-3.5 w-3.5" />
                  Fatturazione Google Cloud
                </Button>
              </a>
            </div>
            <Button variant="secondary" size="sm" onClick={() => onOpenChange(false)} className="h-8">
              Chiudi
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
