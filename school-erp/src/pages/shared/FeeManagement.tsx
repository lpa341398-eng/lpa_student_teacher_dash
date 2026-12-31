import { useSearchParams } from 'react-router-dom';
import { PageHeader, Tabs } from '../../components/ui';
import CollectFee from './CollectFee';
import Receipts from './Receipts';
import Defaulters from './Defaulters';
import FeeSetup from './FeeSetup';

const views = { Collect: CollectFee, Receipts, Defaulters, 'Fee Structures': FeeSetup };
export default function FeeManagement() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') && params.get('tab')! in views ? params.get('tab') : 'Fee Structures') as keyof typeof views;
  const View = views[tab];
  return <><PageHeader title="Fee Management" /><Tabs tabs={Object.keys(views)} value={tab} onChange={(t) => setParams({ tab: t })} /><View /></>;
}
