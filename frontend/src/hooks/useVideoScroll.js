import { useEffect, useRef } from 'react';

/**
 * useVideoScroll — Sincroniza el currentTime del video con el scroll de la página.
 * Crea el efecto "frames congelados que se mueven con el scroll" (Apple-style).
 *
 * Requiere que el video tenga muted + preload="auto".
 * Llama play()->pause() brevemente tras canplay para inicializar el decodificador
 * y evitar el frame negro en browsers que no muestran frames sin reproducción previa.
 *
 * @param {number} scrollFraction - Fracción del scroll total que controla el video (0-1).
 * @returns {React.RefObject} ref para asignar al elemento <video>
 */
export function useVideoScroll(scrollFraction = 0.4) {
  const videoRef = useRef(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleScroll = () => {
      if (!video.duration) return;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (maxScroll <= 0) return;
      const t = Math.min(window.scrollY / (maxScroll * scrollFraction), 1);
      video.currentTime = t * video.duration;
    };

    const initDecoder = () => {
      // Registrar el handler antes de play() para no perder eventos de scroll
      window.addEventListener('scroll', handleScroll, { passive: true });

      // Play breve inicializa el decodificador: sin esto, Chrome/Edge muestran
      // un frame negro al hacer seeking antes de que haya reproducción previa.
      const p = video.play();
      if (p !== undefined) {
        p.then(() => {
          video.pause();
          video.currentTime = 0;
          handleScroll();
        }).catch(() => {
          // Si play() falla (política de autoplay), el scroll seguirá funcionando
          // aunque el primer frame podría verse negro en algunos browsers.
          handleScroll();
        });
      } else {
        video.pause();
        handleScroll();
      }
    };

    if (video.readyState >= 3) {
      initDecoder();
    } else {
      video.addEventListener('canplay', initDecoder, { once: true });
    }

    return () => {
      video.removeEventListener('canplay', initDecoder);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [scrollFraction]);

  return videoRef;
}
