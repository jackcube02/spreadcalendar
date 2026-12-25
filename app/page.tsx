import { member } from './membership';
import html from '../index.html?raw';
import Boot from './Boot';
import Gate from './Gate';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: {searchParams:Promise<Record<string,string>>}) {
  const params=await searchParams;
  if (params.login || params.join || params.setup || !await member()) return <Gate />;
  const body = html.split('<body>')[1].split('</body>')[0];
  return <><div dangerouslySetInnerHTML={{ __html: body }} /><Boot /></>;
}
