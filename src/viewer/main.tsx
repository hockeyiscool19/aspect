import { createRoot } from "react-dom/client";
import { ConfigProvider } from "antd";
import { App } from "./App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <ConfigProvider theme={{ token: { colorPrimary: "#000", borderRadius: 8, fontFamily: '"Inter Tight", Inter, system-ui, -apple-system, sans-serif', fontSize: 15 } }}>
    <App />
  </ConfigProvider>,
);
