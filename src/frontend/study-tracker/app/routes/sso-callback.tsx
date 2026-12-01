import { useEffect } from "react";
import { useSearchParams } from "@remix-run/react";
import { useAppBar } from "~/components/AppBar/AppBarProvider";
import { FaLock } from "react-icons/fa6";

export default function SSOCallback() {
  useAppBar("clean");
  const [searchParams] = useSearchParams();

  useEffect(() => {
    const token = searchParams.get("token");
    const target = searchParams.get("target");
    const username = searchParams.get("username");
    const isNewUser = searchParams.get("new") === "true";

    if (token) {
      console.log("🎟️ Token recebido! A gravar chaves do Tracker...");

      // 1. Gravar com nomes ISOLADOS para o Tracker
      localStorage.setItem("tracker_token", token);
      localStorage.setItem("tracker_jwt", token);

      if (username) {
        localStorage.setItem(
          "tracker_user",
          JSON.stringify({ username, token })
        );
      }

      // 2. A MAGIA DO ISOLAMENTO: Cookies restritas à pasta /tracker/
      document.cookie = `token=${token}; path=/tracker/; max-age=86400; SameSite=Lax`;
      document.cookie = `access_token=${token}; path=/tracker/; max-age=86400; SameSite=Lax`;

      // 3. Redirecionar
      setTimeout(() => {
        const setupParam = isNewUser ? "?setup=true" : "";
        window.location.href = `/tracker/log-in${setupParam}`;
      }, 100);
      
    } else {
      window.location.href = "/tracker/log-in";
    }
  }, [searchParams]);

  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", height: "100vh" }}>
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mb-4" style={{ borderBottomColor: 'transparent', borderRadius: '50%', border: '4px solid #2563eb', borderTopColor: 'transparent', width: '40px', height: '40px', animation: 'spin 1s linear infinite' }}></div>
      <h2 style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
        A iniciar sessão no Study Tracker... <FaLock aria-hidden="true" />
      </h2>
    </div>
  );
}