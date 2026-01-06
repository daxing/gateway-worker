FROM mcr.microsoft.com/dotnet/sdk:7.0 AS build
WORKDIR /src

# copy csproj and restore
COPY roomkit-client.csproj ./
RUN dotnet restore

# copy source
COPY Program.cs ./

# publish
RUN dotnet publish -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/runtime:7.0
WORKDIR /app
COPY --from=build /app/publish ./

ENTRYPOINT ["dotnet", "roomkit-client.dll"]
