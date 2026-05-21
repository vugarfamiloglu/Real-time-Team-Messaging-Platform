import { Navigate } from 'react-router-dom';
import { getToken } from '@/lib/auth';

export default function RootRedirect() {
  return <Navigate to={getToken() ? '/workspaces' : '/sign-in'} replace />;
}
