import React from "react";

/**
 * Global React Error Boundary.
 * Prevents unexpected runtime errors from rendering a blank white screen.
 */
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("Unhandled UI Error:", error, errorInfo);
  }

  handleReload = () => {
    this.setState({ hasError: false, error: null });
    window.location.href = "/";
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px",
            backgroundColor: "var(--bg-canvas, #f8fafc)",
            color: "var(--text-primary, #0f172a)",
            fontFamily: "var(--font-sans, Inter, system-ui, sans-serif)"
          }}
        >
          <div
            style={{
              maxWidth: "460px",
              width: "100%",
              padding: "32px",
              borderRadius: "16px",
              backgroundColor: "var(--bg-surface, #ffffff)",
              border: "1px solid var(--border-subtle, #e2e8f0)",
              textAlign: "center",
              boxShadow: "0 10px 30px rgba(15, 23, 42, 0.08)"
            }}
          >
            <h1 style={{ fontSize: "20px", fontWeight: 700, margin: "0 0 8px" }}>
              Something went wrong
            </h1>
            <p
              style={{
                fontSize: "14px",
                color: "var(--text-secondary, #475569)",
                lineHeight: 1.5,
                margin: "0 0 24px"
              }}
            >
              An unexpected error occurred while rendering this view. Your data is safe — please reload to continue.
            </p>
            <div style={{ display: "flex", gap: "10px", justifyContent: "center" }}>
              <button
                onClick={() => window.location.reload()}
                style={{
                  padding: "10px 18px",
                  borderRadius: "8px",
                  border: "1px solid var(--border-subtle, #cbd5e1)",
                  backgroundColor: "transparent",
                  color: "var(--text-primary, #0f172a)",
                  fontWeight: 600,
                  cursor: "pointer"
                }}
              >
                Reload Page
              </button>
              <button
                onClick={this.handleReload}
                style={{
                  padding: "10px 18px",
                  borderRadius: "8px",
                  border: "none",
                  backgroundColor: "var(--brand-primary, #059669)",
                  color: "#ffffff",
                  fontWeight: 600,
                  cursor: "pointer"
                }}
              >
                Back to Home
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
