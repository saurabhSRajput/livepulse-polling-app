import { LayoutDashboard, LogOut, Moon, Plus, Sun } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'

export function Navbar() {
  const { user, logout } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate('/')
  }

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200 bg-[#FAFAF9]/90 backdrop-blur-sm dark:border-zinc-800 dark:bg-[#09090B]/90">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-[#09090B] transition-opacity hover:opacity-80 dark:text-[#FAFAFA]"
        >
          <span
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#09090B] dark:bg-[#FAFAFA]"
            aria-hidden="true"
          >
            <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
          </span>
          <span className="font-display text-base font-bold tracking-tight">LivePulse</span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-2">
          <button
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition hover:border-zinc-300 hover:text-[#09090B] dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-[#FAFAFA]"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {user ? (
            <>
              <Link
                to="/dashboard"
                className="hidden items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-700 transition hover:bg-zinc-200/60 dark:text-zinc-300 dark:hover:bg-zinc-800 sm:flex"
              >
                <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                Dashboard
              </Link>
              <Link
                to="/create"
                className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-blue-500"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">New Poll</span>
              </Link>
              <button
                onClick={handleLogout}
                title={`Sign out (${user.email})`}
                aria-label="Sign out"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-400 dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-700 transition hover:bg-zinc-200/60 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Log in
              </Link>
              <Link
                to="/register"
                className="rounded-lg bg-[#09090B] px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-zinc-800 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
              >
                Create Poll
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}
