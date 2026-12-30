// Eigener Thread für kurze Pausen: Ist die Leiste verdeckt, bremst der Browser setTimeout dort auf eine Sekunde.
onmessage = e => setTimeout(() => postMessage(e.data[0]), e.data[1]);
