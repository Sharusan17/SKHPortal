// A car maker's logo, in one colour. From simple-icons, which has no Mercedes-Benz or Land Rover, so those are drawn here.
import {
  siAmg, siAudi, siBmw, siVolkswagen, siFord, siVauxhall, siMini, siToyota, siNissan, siHonda, siHyundai, siKia, siVolvo, siSkoda, siSeat, siPorsche, siTesla, siMazda, siPeugeot, siRenault, siCitroen, siFiat, siBentley, siAstonmartin, siFerrari, siLamborghini, siMaserati, siMclaren, siRollsroyce, siSuzuki, siJeep, siDacia, siSmart, siSubaru, siMitsubishi, siPolestar, siMg, siInfiniti,
} from "simple-icons";

const PATHS: Record<string, string> = {
  amg: siAmg.path,
  audi: siAudi.path, bmw: siBmw.path, volkswagen: siVolkswagen.path, ford: siFord.path, vauxhall: siVauxhall.path, mini: siMini.path,
  toyota: siToyota.path, nissan: siNissan.path, honda: siHonda.path, hyundai: siHyundai.path, kia: siKia.path, volvo: siVolvo.path,
  skoda: siSkoda.path, seat: siSeat.path, porsche: siPorsche.path, tesla: siTesla.path, mazda: siMazda.path, peugeot: siPeugeot.path,
  renault: siRenault.path, citroen: siCitroen.path, fiat: siFiat.path, bentley: siBentley.path, astonmartin: siAstonmartin.path, ferrari: siFerrari.path,
  lamborghini: siLamborghini.path, maserati: siMaserati.path, mclaren: siMclaren.path, rollsroyce: siRollsroyce.path, suzuki: siSuzuki.path, jeep: siJeep.path,
  dacia: siDacia.path, smart: siSmart.path, subaru: siSubaru.path, mitsubishi: siMitsubishi.path, polestar: siPolestar.path, mg: siMg.path,
  infiniti: siInfiniti.path,
};
const Mercedes = (
  <g fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10.6" />
    <path fill="currentColor" stroke="none" d="M12 2.3 13.1 11.3 20.4 16.9 12 13.3 3.6 16.9 10.9 11.3Z" />
  </g>
);
const LandRover = (
  <g transform="translate(0 6) scale(.5)" fontSize="7.6" fontWeight="800" fontStyle="italic" fontFamily="Arial, sans-serif" fill="currentColor" textAnchor="middle">
    <ellipse cx="24" cy="12" rx="23" ry="11" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <text x="24" y="11">LAND</text><text x="24" y="18.5">ROVER</text>
  </g>
);
const DRAWN: Record<string, JSX.Element> = { mercedesbenz: Mercedes, mercedes: Mercedes, landrover: LandRover, rangerover: LandRover };

/** Nothing for a make we have no logo for. */
export default function MakeLogo({ make, size = 40 }: { make: string; size?: number }) {
  const key = make.normalize("NFD").toLowerCase().replace(/[^a-z]/g, "");
  const mark = DRAWN[key] ?? (PATHS[key] ? <path fill="currentColor" d={PATHS[key]} /> : null);
  return mark && <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">{mark}</svg>;
}
