import React from "react";

import { Sidebar, SidebarContent } from "@/components/ui/sidebar.tsx";

export const AppSidebar = ({
  ...props
}: React.ComponentProps<typeof Sidebar>) => {
  return (
    <Sidebar
      className="top-(--header-height) h-[calc(100svh-var(--header-height))]!"
      {...props}
    >
      <SidebarContent />
    </Sidebar>
  );
};
