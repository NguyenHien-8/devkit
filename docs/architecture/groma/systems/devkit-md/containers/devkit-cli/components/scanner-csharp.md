---
type: C4 Component
title: C# scanner
status: stable
tags:
  - scanning
  - stable
groma:
  id: scanner-csharp
  parent: devkit-cli
  code:
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/Command.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/Contract.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/HttpEndpoints.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/HttpEvidence.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/HttpRequests.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/HttpRoutes.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/HttpSyntax.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/OperationEvidence.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/OperationId.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/OperationTokens.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/PartialSourceUnits.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/Program.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/ProjectFile.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/ProjectGraph.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/RazorTemplate.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/ScanRequest.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/Scanner.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/SourceOutline.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/SourceProject.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/test/ComparedOperationTests.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/test/ContractTests.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/test/CoverageTests.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/test/HttpEvidenceTests.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/test/OperationTests.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/test/OutlineTests.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/test/ProjectGraphTests.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/test/ScannerFixture.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/test/ScannerTests.cs
    - scanner: csharp
      file: engines/groma/plugins/scanners/csharp/dotnet/test/SourceUnitTests.cs
    - scanner: typescript
      file: engines/groma/plugins/scanners/csharp/src/adapter.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/csharp/src/config.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/csharp/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/csharp/src/process.ts
  color: violet
  icon: code
---

C# project evidence through Roslyn.
