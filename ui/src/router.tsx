import { type ComponentType } from "react";
import { createBrowserRouter } from "react-router";

const lazy =
  (importFn: () => Promise<{ default: ComponentType }>) =>
  async (): Promise<{ Component: ComponentType }> => {
    const { default: Component } = await importFn();
    return { Component };
  };

export const router: ReturnType<typeof createBrowserRouter> =
  createBrowserRouter([
    {
      path: "/",
      lazy: lazy(() => import("@/features/core/pages/IndexPage")),
    },
  ]);
