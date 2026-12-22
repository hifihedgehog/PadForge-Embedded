"""Two HTTPS test servers that differ in one thing: whether the handshake asks
the client for a certificate.

Usage: python3 abtls.py CERT KEY ASK_PORT PLAIN_PORT SECONDS

CERT and KEY are a throwaway self-signed pair, such as
openssl req -x509 -newkey rsa:2048 -nodes -subj /CN=abtest makes. ASK_PORT
sends a CertificateRequest with no CA names, as .NET's HttpListener does on
Linux (HttpConnection.cs 108 passes clientCertificateRequired true, and
openssl s_client read "No client certificate CA names sent"). PLAIN_PORT
sends none, as the box's own build of that listener does
(httplistener/HttpListener.Certificates.cs) and as http.sys does for
PadForge's binding: WebControllerTls.cs 110-111 sets no
clientcertnegotiation, which netsh's help gives as disabled by
default. Each connection's handshake result is printed with its port and
how long it took. No addresses are printed.
"""
import socket
import ssl
import sys
import threading
import time

PAGE = b"<!DOCTYPE html><html><head><title>ab-ok</title></head><body>ok</body></html>"


def serve(port, ask, cert, key, stop_at, lock):
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(cert, key)
    ctx.verify_mode = ssl.CERT_OPTIONAL if ask else ssl.CERT_NONE
    lsock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    lsock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    lsock.bind(("0.0.0.0", port))
    lsock.listen(8)
    lsock.settimeout(1.0)
    name = "ask" if ask else "plain"
    while time.time() < stop_at:
        try:
            conn, _ = lsock.accept()
        except socket.timeout:
            continue
        threading.Thread(target=handle, args=(conn, ctx, name, port, lock), daemon=True).start()
    lsock.close()


def handle(conn, ctx, name, port, lock):
    t0 = time.time()
    conn.settimeout(15.0)
    try:
        tls = ctx.wrap_socket(conn, server_side=True)
    except Exception as ex:  # report the kind only
        with lock:
            print(f"{name} {port}: handshake failed after {time.time() - t0:.2f} s: {type(ex).__name__}: {ex}", flush=True)
        conn.close()
        return
    with lock:
        print(f"{name} {port}: handshake done after {time.time() - t0:.2f} s, {tls.version()}, client certificate {'sent' if tls.getpeercert(binary_form=True) else 'none'}", flush=True)
    try:
        data = b""
        while b"\r\n\r\n" not in data:
            chunk = tls.recv(4096)
            if not chunk:
                break
            data += chunk
        line = data.split(b"\r\n", 1)[0].decode("latin-1")
        method = line.split(" ", 1)[0] if line else "(none)"
        tls.sendall(b"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: " + str(len(PAGE)).encode() + b"\r\nConnection: close\r\n\r\n" + PAGE)
        with lock:
            print(f"{name} {port}: answered {method} after {time.time() - t0:.2f} s", flush=True)
    except Exception as ex:
        with lock:
            print(f"{name} {port}: request failed: {type(ex).__name__}", flush=True)
    finally:
        try:
            tls.close()
        except Exception:
            pass


def main():
    cert, key, ask_port, plain_port, seconds = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), float(sys.argv[5])
    stop_at = time.time() + seconds
    lock = threading.Lock()
    threads = [threading.Thread(target=serve, args=(ask_port, True, cert, key, stop_at, lock)),
               threading.Thread(target=serve, args=(plain_port, False, cert, key, stop_at, lock))]
    for t in threads:
        t.start()
    print(f"serving ask on {ask_port} and plain on {plain_port} for {seconds:.0f} s", flush=True)
    for t in threads:
        t.join()
    print("stopped", flush=True)


if __name__ == "__main__":
    main()
