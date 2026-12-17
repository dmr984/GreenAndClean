'use client';
import React, { useState, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Menu, LogOut, Users, Home, Loader2, Calendar, Plane, Settings, ListChecks, Circle, Calculator, Video, CalendarDays, ExternalLink, FileText, LayoutList, Cloud } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Image from 'next/image';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { useUser } from '@/hooks/use-user';
import { useFirestore } from '@/firebase';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { ChangeCodeDialog } from '@/components/change-code-dialog';
import { NotificationBell } from '@/components/notification-bell';
import { CloudStorageMonitorDialog, runDailyNotificationAutoPruneIfNeeded } from '@/components/cloud-storage-monitor-dialog';

type Operator = {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
};

export default function DashboardLayout({ children }: { children: React.ReactNode; }) {
  const { user, isLoading } = useUser();
  const firestore = useFirestore();
  const pathname = usePathname();
  const router = useRouter();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isCloudMonitorOpen, setIsCloudMonitorOpen] = useState(false);
  const [operators, setOperators] = useState<Operator[]>([]);

  useEffect(() => {
    if (user?.role === 'admin' && firestore) {
      runDailyNotificationAutoPruneIfNeeded(firestore).catch(() => {});
    }
  }, [user, firestore]);

  useEffect(() => {
    if (user?.role === 'admin' && firestore) {
      const operatorsQuery = query(collection(firestore, 'app-users'), where('role', '==', 'operator'));
      const unsubscribe = onSnapshot(operatorsQuery, (snapshot) => {
        const usersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Operator));
        usersData.sort((a, b) => (a.firstName + a.lastName).localeCompare(b.firstName + b.lastName, undefined, { numeric: true }));
        setOperators(usersData);
      });
      return () => unsubscribe();
    }
  }, [user, firestore]);
  
  const handleLogout = async () => {
    localStorage.removeItem('user');
    window.location.href = '/';
  }

  const getAvatarFallback = () => {
     if (user?.firstName && user?.lastName) {
        return `${user.firstName[0]}${user.lastName[0]}`.toUpperCase();
     }
     if (user?.username) {
        return user.username.substring(0, 2).toUpperCase();
     }
     return "U";
  }
  
  const showBackButton = pathname !== '/dashboard';
  
  if (isLoading || !user) {
    return (
      <div className="flex flex-1 items-center justify-center h-screen">
        <div className="flex flex-col items-center gap-2">
          <Loader2 className="h-8 w-8 animate-spin" />
          <p className="text-muted-foreground">Caricamento...</p>
        </div>
      </div>
    );
  }
  
  return (
    <>
    <div className="flex flex-col min-h-screen w-full">
        <header className="flex h-14 items-center gap-4 border-b bg-muted/40 px-4 lg:h-[60px] lg:px-6 no-print">
           <div className="flex items-center gap-2">
            <Sheet open={isSidebarOpen} onOpenChange={setIsSidebarOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="shrink-0 relative">
                  <Menu className="h-5 w-5" />
                  <span className="sr-only">Apri menu di navigazione</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="flex flex-col">
                 <SheetHeader className="text-left">
                  <SheetTitle className="flex items-center justify-between">
                     <div className="flex items-center gap-3">
                       <Avatar>
                          <AvatarFallback>{getAvatarFallback()}</AvatarFallback>
                       </Avatar>
                       <div>
                          <p className="text-base font-semibold leading-none">{`${user?.firstName} ${user?.lastName}`}</p>
                          <p className="text-xs leading-tight text-muted-foreground mt-1">Codice: {user?.username}</p>
                       </div>
                     </div>
                     {user?.role === 'admin' && <NotificationBell />}
                  </SheetTitle>
                 </SheetHeader>
                 <Separator className="my-2"/>
                 <nav className="grid gap-2 text-lg font-medium">
                    <Link href="/dashboard" passHref>
                        <Button variant={pathname === '/dashboard' ? 'secondary': 'ghost'} className="justify-start gap-2 w-full" onClick={() => setIsSidebarOpen(false)}>
                            <Home className="h-5 w-5" /> Dashboard
                        </Button>
                    </Link>
                     {user?.role === 'operator' && (
                        <>
                        <Link href="/dashboard/requests" passHref>
                            <Button variant={pathname === '/dashboard/requests' ? 'secondary' : 'ghost'} className="justify-start gap-2 w-full" onClick={() => setIsSidebarOpen(false)}>
                                <Plane className="h-5 w-5" /> Ferie e Permessi
                            </Button>
                        </Link>
                        </>
                    )}
                    {user?.role === 'admin' && (
                        <>
                           <Link href="/dashboard/operators" passHref>
                            <Button variant={pathname.startsWith('/dashboard/operators') ? 'secondary': 'ghost'} className="justify-start gap-2 w-full" onClick={() => setIsSidebarOpen(false)}>
                                <Users className="h-5 w-5" /> Gestione Operatori
                            </Button>
                           </Link>
                           <Link href="/dashboard/operator-calculations" passHref>
                            <Button variant={pathname.startsWith('/dashboard/operator-calculations') ? 'secondary': 'ghost'} className="justify-start gap-2 w-full" onClick={() => setIsSidebarOpen(false)}>
                                <Calculator className="h-5 w-5" /> Situazione Attuale Operatori
                            </Button>
                           </Link>
                           <Link href="/dashboard/daily-summary" passHref>
                            <Button variant={pathname.startsWith('/dashboard/daily-summary') ? 'secondary': 'ghost'} className="justify-start gap-2 w-full" onClick={() => setIsSidebarOpen(false)}>
                                <CalendarDays className="h-5 w-5" /> Report Giornaliero
                            </Button>
                          </Link>
                           <Link href="/dashboard/weekly-report" passHref>
                            <Button variant={pathname.startsWith('/dashboard/weekly-report') ? 'secondary': 'ghost'} className="justify-start gap-2 w-full" onClick={() => setIsSidebarOpen(false)}>
                                <LayoutList className="h-5 w-5" /> Report Settimanale
                            </Button>
                          </Link>
                           <Link href="/dashboard/monthly-report" passHref>
                            <Button variant={pathname.startsWith('/dashboard/monthly-report') ? 'secondary': 'ghost'} className="justify-start gap-2 w-full" onClick={() => setIsSidebarOpen(false)}>
                                <FileText className="h-5 w-5" /> Report del Mese
                            </Button>
                          </Link>
                           <Link href="/dashboard/foglio-presenze" passHref>
                            <Button variant={pathname.startsWith('/dashboard/foglio-presenze') ? 'secondary': 'ghost'} className="justify-start gap-2 w-full" onClick={() => setIsSidebarOpen(false)}>
                                <ListChecks className="h-5 w-5" /> Foglio Presenze
                            </Button>
                          </Link>
                        </>
                    )}
                 </nav>
                 <div className="mt-auto">
                    <Separator className="my-2"/>
                     <Button variant="ghost" className="justify-start gap-2 w-full" onClick={() => { setIsSettingsOpen(true); setIsSidebarOpen(false); } }>
                      <Settings className="h-5 w-5" /> Impostazioni
                   </Button>
                    {user?.role === 'admin' && (
                        <>
                          <Button variant="ghost" className="justify-start gap-2 w-full" onClick={() => { setIsCloudMonitorOpen(true); setIsSidebarOpen(false); }}>
                              <Cloud className="h-5 w-5" /> Spazio Cloud &amp; Pulizia
                          </Button>
                          <a href="https://console.firebase.google.com/project/studio-9716245358-f94b8/usage?authuser=franz984.marino@gmail.com" target="_blank" rel="noopener noreferrer" className="w-full">
                              <Button variant='ghost' className="justify-start gap-2 w-full" onClick={() => setIsSidebarOpen(false)}>
                                  <ExternalLink className="h-5 w-5" /> Utilizzo e Fatturazione
                              </Button>
                          </a>
                        </>
                    )}
                    <Button variant="ghost" className="justify-start gap-2 w-full" onClick={handleLogout}>
                      <LogOut className="h-5 w-5" /> Esci
                   </Button>
                 </div>
              </SheetContent>
            </Sheet>

             {showBackButton && (
               <Button variant="outline" size="icon" className="shrink-0" onClick={() => router.back()}>
                  <ArrowLeft className="h-4 w-4" />
                  <span className="sr-only">Torna indietro</span>
               </Button>
              )}
           </div>

          <div className="flex-1 flex justify-center min-w-0">
            <Link href="/dashboard" className="flex items-center gap-2 sm:gap-3 font-semibold text-sm sm:text-base md:text-lg truncate">
                <span className="uppercase tracking-wider whitespace-nowrap truncate">SERVECO SRL</span>
                <Image src="https://i.postimg.cc/GhwM2hg1/1764199658760.png" alt="Serveco Logo" width={28} height={28} className="h-7 w-7 sm:h-8 sm:w-8 rounded-full shrink-0"/>
            </Link>
          </div>

          <div className="flex justify-end items-center gap-1.5 sm:gap-3 shrink-0">
             {user?.role === 'admin' && (
               <Button
                 variant="outline"
                 size="sm"
                 onClick={() => setIsCloudMonitorOpen(true)}
                 className="h-8 px-2 sm:px-3 gap-1.5 text-xs font-medium"
                 title="Monitora Spazio Cloud Firestore e Pulizia Automatica"
               >
                 <Cloud className="h-4 w-4 text-primary" />
                 <span className="hidden sm:inline">Spazio Cloud</span>
               </Button>
             )}
             {user?.role === 'admin' && <NotificationBell />}
          </div>
        </header>
        <main className="flex flex-1 flex-col gap-3 sm:gap-4 lg:gap-6 p-2 sm:p-4 lg:p-6 max-w-full overflow-x-hidden">
            {children}
        </main>
    </div>
    <ChangeCodeDialog isOpen={isSettingsOpen} onOpenChange={setIsSettingsOpen} userId={user?.id || null} role={user?.role} />
    {user?.role === 'admin' && (
      <CloudStorageMonitorDialog open={isCloudMonitorOpen} onOpenChange={setIsCloudMonitorOpen} />
    )}
    </>
  );
}