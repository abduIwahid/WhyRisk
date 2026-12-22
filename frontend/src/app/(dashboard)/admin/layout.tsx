import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { AdminTabs } from "@/components/shared/AdminTabs"
import { getCurrentProfile, getCurrentUser } from "@/lib/current-profile"

export const dynamic = 'force-dynamic'

// Tab title + noindex for the admin segment (audit 22 Dec). The
// (dashboard) and patient layouts are client components and cannot
// export metadata; this server layout can.
export const metadata: Metadata = {
  title: { default: "Admin Panel", template: "%s: WhyRisk" },
  robots: { index: false, follow: false },
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Shared per-request reads (React cache): the admin page rendered
  // under this layout reuses the same getUser + profile row.
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  const profile = await getCurrentProfile()

  const allowedRoles = ['super_admin', 'hospital_admin', 'data_scientist']
  if (!profile || !profile.role || !allowedRoles.includes(profile.role)) {
    redirect('/dashboard')
  }

  return (
    <div className="space-y-6 lg:space-y-8 2xl:space-y-10">
      <div>
        <h1 className="text-2xl sm:text-3xl 2xl:text-4xl font-bold tracking-tight">Admin Panel</h1>
        <p className="text-sm md:text-base text-muted-foreground mt-1">
          Manage users, review model performance, check the training-data drift baseline, and audit system activity.
        </p>
      </div>
      <AdminTabs />
      <div>{children}</div>
    </div>
  )
}
