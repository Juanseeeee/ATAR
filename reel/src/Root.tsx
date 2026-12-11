import { Composition, Still } from 'remotion';
import { FPS, HEIGHT, TOTAL_SECONDS, WIDTH } from './config';
import { Reel } from './Reel';
import { Institucional } from './inst/Institucional';
import { IconosMockup, MH, MW } from './industria/IconosMockup';
import { IFPS as NFPS, IH as NH, ITOTAL as NTOTAL, IW as NW, Industria } from './industria/Industria';
import { CH, CW, Carrusel, PLACAS } from './carrusel/Carrusel';
import { CFPS, CH as KH, CW as KW, Cambios, TOTAL_CAMBIOS } from './cambios/Cambios';
import { COMPRADORES, FPS as IFPS, GENERAL, H as IH, PROVEEDORES, TOTAL as ITOTAL, W as IW } from './inst/config';

export const Root = () => (
  <>
  <Composition component={Reel} durationInFrames={TOTAL_SECONDS * FPS} fps={FPS} height={HEIGHT} id="AtarReel" width={WIDTH} />
  <Composition component={Institucional} defaultProps={{ v: GENERAL }} durationInFrames={ITOTAL} fps={IFPS} height={IH} id="AtarInstitucional" width={IW} />
  <Composition component={Institucional} defaultProps={{ v: COMPRADORES }} durationInFrames={ITOTAL} fps={IFPS} height={IH} id="AtarCompradores" width={IW} />
  <Composition component={Institucional} defaultProps={{ v: PROVEEDORES }} durationInFrames={ITOTAL} fps={IFPS} height={IH} id="AtarProveedores" width={IW} />
  <Still component={IconosMockup} height={MH} id="AtarIconosMockup" width={MW} />
  <Composition component={Industria} durationInFrames={NTOTAL} fps={NFPS} height={NH} id="AtarIndustria" width={NW} />
  <Composition component={Cambios} durationInFrames={TOTAL_CAMBIOS} fps={CFPS} height={KH} id="AtarCambios" width={KW} />
  <Composition component={Carrusel} durationInFrames={PLACAS.length} fps={1} height={CH} id="AtarCarrusel" width={CW} />
  </>
);
