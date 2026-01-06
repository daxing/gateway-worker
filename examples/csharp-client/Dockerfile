FROM mcr.microsoft.com/dotnet/sdk:7.0 AS build
WORKDIR /src

# copy project files
COPY roomkit-client.csproj ./
RUN dotnet restore

# copy source files
COPY *.cs ./

# publish
RUN dotnet publish -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/runtime:7.0
WORKDIR /app
COPY --from=build /app/publish ./

ENTRYPOINT ["dotnet", "roomkit-client.dll"]
