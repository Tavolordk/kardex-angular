@echo off
setlocal
pushd "%~dp0" || exit /b 1
set "archivo=kardex-front-1.0.0.tar"
set "temporal=%archivo%.%RANDOM%.%RANDOM%.partial"
docker buildx build --platform linux/amd64 --tag kardex-front:1.0.0 --output "type=docker,dest=%temporal%" .
if errorlevel 1 goto fallo
move /y "%temporal%" "%archivo%" >nul
if errorlevel 1 goto fallo
echo Imagen generada: "%CD%\%archivo%"
popd
exit /b 0

:fallo
if exist "%temporal%" del /q "%temporal%"
popd
exit /b 1
