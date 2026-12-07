import { redirect } from 'next/navigation';

export default function AdminClientesRedirectPage() {
  redirect('/admin/catalogo?tab=CLIENTES');
}
