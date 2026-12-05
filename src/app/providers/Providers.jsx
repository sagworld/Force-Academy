import { AuthProvider } from "./AuthContext.jsx";
import { UIProvider } from "./UIContext.jsx";

export default function Providers({ children }) {
  return (
    <AuthProvider>
      <UIProvider>{children}</UIProvider>
    </AuthProvider>
  );
}
