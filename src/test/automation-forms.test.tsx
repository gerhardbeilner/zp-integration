import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TestRunForm } from '@/components/admin/AutomationForms';
import type { Version } from '@/lib/automation';
afterEach(cleanup);
const base: Pick<Version, 'flow_id' | 'environment_id' | 'version' | 'definition'>={flow_id:'f',environment_id:'e',version:1,definition:{fields:[],steps:[],expectedResult:'x'}};
const versions:Version[]=[
 {...base,id:'a',name:'Bank A',status:'approved',definition:{...base.definition,fields:[{key:'vorname',label:'Vorname',type:'text',required:true,options:[]}]}},
 {...base,id:'b',name:'Bank B',status:'draft',definition:{...base.definition,fields:[{key:'iban',label:'Test-IBAN',type:'text',required:true,options:[]},{key:'mail',label:'Kontakt-Mail',type:'email',required:true,options:[]}]}},
 {...base,id:'c',name:'Bank C',status:'disabled'},
];
describe('Neuer Testauftrag: dynamische Felder',()=>{
 it('lädt die Felder des gewählten Ablaufs und sperrt ohne Bestätigung synthetischer Daten',()=>{
  const save=vi.fn();render(<TestRunForm versions={versions} onSave={save} pending={false}/>);
  expect(screen.queryByRole('option',{name:/Bank C/})).toBeNull();
  fireEvent.change(screen.getByLabelText('Kontoeröffnungs-Testablauf'),{target:{value:'a'}});
  expect(screen.getByLabelText('Vorname')).toBeInTheDocument();expect(screen.queryByLabelText('Test-IBAN')).toBeNull();
  fireEvent.change(screen.getByLabelText('Kontoeröffnungs-Testablauf'),{target:{value:'b'}});
  expect(screen.getByLabelText('Test-IBAN')).toBeInTheDocument();expect(screen.queryByLabelText('Vorname')).toBeNull();
  expect(screen.getByLabelText('Kontakt-Mail')).toBeDisabled();
  const button=screen.getByRole('button',{name:'Testauftrag als Entwurf speichern'});expect(button).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/ausschließlich synthetische Testdaten/));expect(button).toBeEnabled();
 });
});
