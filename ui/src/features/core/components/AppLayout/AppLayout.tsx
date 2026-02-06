import React from "react";

import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar.tsx";
import { AppHeader } from "@/features/core/components/AppLayout/AppHeader.tsx";
import { AppSidebar } from "@/features/core/components/AppLayout/AppSidebar.tsx";

type AppLayoutProps = React.ComponentProps<typeof SidebarInset>;

export const AppLayout = ({ children, ...otherProps }: AppLayoutProps) => {
  return (
    <div className="[--header-height:calc(--spacing(14))]">
      <SidebarProvider className="flex flex-col">
        <AppHeader />
        <div className="flex flex-1">
          <AppSidebar />
          <SidebarInset {...otherProps}>{children}</SidebarInset>
        </div>
      </SidebarProvider>
    </div>
  );
};
