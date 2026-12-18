"use client";
import { useState } from "react";
import Link from "next/link";
import { LineChart } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { TryCommand } from "@/components/app/try-command";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TimelineView } from "@/components/health/timeline-view";
import { DiaryForm } from "@/components/health/diary-form";

export default function TimelinePage() {
  const [refresh, setRefresh] = useState(0);
  return (
    <div>
      <PageHeader title="Health timeline" subtitle="Reports, doctor notes, ASHA visits, your own readings and symptoms, and appointments — in one place.">
        <Link href="/trends" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-white px-4 font-semibold hover:border-brand-300"><LineChart className="size-4" aria-hidden />Health trends</Link>
      </PageHeader>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2"><TimelineView refreshKey={refresh} /></div>
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Add to my health diary</CardTitle></CardHeader>
            <CardContent><DiaryForm onSaved={() => setRefresh((n) => n + 1)} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Or say it</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <TryCommand cmd="My blood pressure today is 130 over 85" />
              <TryCommand cmd="ఖాళీ కడుపు షుగర్ 110" />
              <TryCommand cmd="मुझे बुखार और खांसी है" />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
