import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // البيانات لا تتغير كل ثانية: مهلة قصيرة تمنع إعادة الجلب عند كل تنقل/تركيز
        staleTime: 60_000,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: false,
        retry: 1,
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // تحميل كود القسم وبياناته عند نية التنقل (تمرير/لمس الرابط) قبل النقر
    defaultPreload: "intent",
    defaultPreloadStaleTime: 30_000,
  });

  return router;
};
