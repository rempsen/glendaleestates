import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { usePricingQueueCount } from '@/hooks/usePricingQueue';
import { useMyOpenTaskCount } from '@/hooks/useFollowUpTasks';
import { useRole } from '@/hooks/useRole';
import { navItemsFor } from '@/lib/rolePermissions';
import { 
  LayoutDashboard, 
  Home, 
  BarChart3, 
  FileText, 
  Settings,
  Menu,
  X,
  ChevronRight,
  Inbox,
  LogOut,
  DollarSign,
  Users,
  Download,
  Mail,
  ClipboardList,
  Receipt,
  Bell
} from 'lucide-react';

interface AdminLayoutProps {
  children: React.ReactNode;
}

import { GitGraph, FileSearch, Hourglass, ListChecks } from 'lucide-react';
import { CommandPalette } from '@/components/CommandPalette';

const PRICING_QUEUE_PATH = '/admin/pricing-queue';
const TASKS_PATH = '/admin/tasks';

// Which items a role sees lives in src/lib/rolePermissions.ts (staff: no Pricing Control, Users, QuickBooks, settings).
const NAV_ICONS: Record<string, typeof Home> = {
  '/admin/quotes': FileSearch,
  [PRICING_QUEUE_PATH]: Hourglass,
  [TASKS_PATH]: ListChecks,
  '/admin': LayoutDashboard,
  '/admin/pipeline': GitGraph,
  '/admin/submissions': Inbox,
  '/admin/homes': Home,
  '/admin/project-management': ClipboardList,
  '/admin/sales-analytics': BarChart3,
  '/admin/reports': FileText,
  '/admin/export': Download,
  '/admin/pricing': DollarSign,
  '/admin/users': Users,
  '/admin/email-preview': Mail,
  '/admin/settings/quickbooks': Receipt,
  '/admin/settings/notifications': Bell,
};

export function AdminLayout({ children }: AdminLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const queueCount = usePricingQueueCount();
  const myTaskCount = useMyOpenTaskCount();
  const { role } = useRole();
  const navItems = navItemsFor(role).map((i) => ({ ...i, icon: NAV_ICONS[i.path] ?? Settings }));

  const handleSignOut = async () => {
    await signOut();
    navigate('/auth');
  };

  return (
    <div className="min-h-screen bg-muted/30">
      <CommandPalette />
      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-50 bg-background border-b border-border">
        <div className="flex items-center justify-between p-4">
          <Logo />
          <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(true)}>
            <Menu className="w-5 h-5" />
          </Button>
        </div>
      </header>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div 
          className="fixed inset-0 z-50 bg-foreground/20 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={cn(
        "fixed top-0 left-0 z-50 h-full w-64 bg-card border-r border-border transform transition-transform duration-200 lg:translate-x-0",
        sidebarOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="flex flex-col h-full">
          {/* Sidebar Header */}
          <div className="p-4 border-b border-border">
            <div className="flex items-center justify-between">
              <Logo />
              <Button 
                variant="ghost" 
                size="icon" 
                className="lg:hidden"
                onClick={() => setSidebarOpen(false)}
              >
                <X className="w-5 h-5" />
              </Button>
            </div>
          </div>

          {/* Navigation */}
          <nav className="flex-1 p-4 space-y-1">
            {navItems.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setSidebarOpen(false)}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                    isActive 
                      ? "bg-primary text-primary-foreground" 
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <item.icon className="w-5 h-5" />
                  {item.label}
                  {item.path === PRICING_QUEUE_PATH && !!queueCount && (
                    <span
                      className="ml-auto min-w-5 rounded-full bg-amber-500 px-1.5 text-center text-xs font-semibold leading-5 text-white"
                      aria-label={`${queueCount} open pricing request${queueCount === 1 ? '' : 's'}`}
                    >
                      {queueCount}
                    </span>
                  )}
                  {item.path === TASKS_PATH && !!myTaskCount && (
                    <span
                      className={cn('ml-auto min-w-5 rounded-full px-1.5 text-center text-xs font-semibold leading-5 tabular-nums', isActive ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-primary/10 text-primary')}
                      aria-label={`${myTaskCount} open task${myTaskCount === 1 ? '' : 's'} assigned to you`}
                    >
                      {myTaskCount}
                    </span>
                  )}
                  {isActive && <ChevronRight className={cn('w-4 h-4', !((item.path === PRICING_QUEUE_PATH && queueCount) || (item.path === TASKS_PATH && myTaskCount)) && 'ml-auto')} />}
                </Link>
              );
            })}
          </nav>

          {/* Sidebar Footer */}
          <div className="p-4 border-t border-border space-y-2">
            {user && (
              <div className="px-3 py-2 text-xs text-muted-foreground truncate">
                {user.email}
              </div>
            )}
            <button
              onClick={handleSignOut}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors w-full"
            >
              <LogOut className="w-5 h-5" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="lg:ml-64">
        <div className="p-4 md:p-6 lg:p-8">
          {children}
        </div>
      </main>
    </div>
  );
}
