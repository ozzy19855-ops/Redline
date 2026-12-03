import { lazy, Suspense } from "react";
import { Hub } from "./components/Hub";
import { useRoute } from "./lib/router";
import { useProgressReady } from "./state/progress";

const Workspace = lazy(() => import("./components/Workspace").then((m) => ({ default: m.Workspace })));
const ExamPage = lazy(() => import("./exam/ExamPage").then((m) => ({ default: m.ExamPage })));
const CertificatePage = lazy(() => import("./exam/CertificatePage").then((m) => ({ default: m.CertificatePage })));
const Review = lazy(() => import("./components/Review").then((m) => ({ default: m.Review })));
const Sandbox = lazy(() => import("./components/Sandbox").then((m) => ({ default: m.Sandbox })));

const Loading = () => <div className="grid h-full place-items-center text-[13px] text-dim">Loading…</div>;

export function App() {
  const route = useRoute();
  const ready = useProgressReady();

  if (!ready) return <Loading />;
  return (
    <Suspense fallback={<Loading />}>
      {route.name === "sandbox" ? (
        <Sandbox lang={route.lang} />
      ) : route.name === "review" ? (
        <Review />
      ) : route.name === "exam" ? (
        <ExamPage courseId={route.courseId} />
      ) : route.name === "certificate" ? (
        <CertificatePage courseId={route.courseId} />
      ) : route.name === "lesson" ? (
        <Workspace courseId={route.courseId} lessonId={route.lessonId} />
      ) : (
        <Hub />
      )}
    </Suspense>
  );
}
