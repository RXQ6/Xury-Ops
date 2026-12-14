import { CircleHelp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../design/ui/button';
export function Missing({ entry, title }: { entry: string; title: string }) {
  return <main className="mx-auto max-w-xl space-y-4 p-8"><CircleHelp /><h1 className="text-xl font-semibold">{title}</h1><Button asChild><Link to={entry}>返回经营概览</Link></Button></main>;
}
