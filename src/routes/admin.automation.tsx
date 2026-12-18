import { createFileRoute,getRouteApi } from '@tanstack/react-router';
import { z } from 'zod';
import { AutomationWorkspace,automationViews } from '@/components/admin/AutomationWorkspace';
export const Route=createFileRoute('/admin/automation')({
 validateSearch:z.object({view:z.string().optional(),run:z.string().optional()}),
 head:()=>({meta:[{title:'Automation – Admin-Portal'},{name:'description',content:'Autorisierte Testabläufe mit synthetischen Daten verwalten und kontrollieren.'},{property:'og:title',content:'Automation – Admin-Portal'},{property:'og:description',content:'Bank-Testumgebungen, Ablaufversionen und isolierte Testaufträge.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),
 component:AutomationPage,
});
function AutomationPage(){
 const api=getRouteApi('/admin/automation'),search=api.useSearch(),navigate=api.useNavigate();
 const view=automationViews.some(([v])=>v===search.view)?search.view!:'overview';
 const run=search.run&&z.string().uuid().safeParse(search.run).success?search.run:undefined;
 return <AutomationWorkspace view={view} runId={run} onNavigate={(view,run)=>void navigate({search:{view,...(run?{run}:{})}})}/>;
}
