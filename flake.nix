{
  description = "Development tools for the State Sync Thunderbird extension";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = {nixpkgs, ...}: let
    forAllSystems = f:
      nixpkgs.lib.genAttrs ["x86_64-linux" "aarch64-linux"] (
        system: f nixpkgs.legacyPackages.${system}
      );

    formatters = pkgs: [
      pkgs.treefmt
      pkgs.alejandra
      pkgs.just
      pkgs.prettier
      pkgs.ruff
      pkgs.shfmt
      pkgs.taplo
    ];

    testTools = pkgs: [
      pkgs.bash
      pkgs.cocogitto
      pkgs.git
      pkgs.jq
      pkgs.just
      pkgs.nodejs-slim_24
      pkgs.python3
    ];
  in {
    devShells = forAllSystems (pkgs: {
      default = pkgs.mkShellNoCC {
        packages =
          formatters pkgs
          ++ testTools pkgs
          ++ [
            pkgs.gh
            pkgs.koji
            pkgs.openssh
          ];
      };
    });

    formatter = forAllSystems (pkgs:
      pkgs.writeShellApplication {
        name = "fmt";
        runtimeInputs = formatters pkgs;
        text = ''exec treefmt "$@"'';
      });

    checks = forAllSystems (pkgs: let
      check = name: tools: command:
        pkgs.runCommand name {nativeBuildInputs = tools;} ''
          export HOME="$TMPDIR"
          cp -R ${./.} source
          chmod -R u+w source
          cd source
          ${command}
          touch "$out"
        '';
    in {
      formatting = check "state-sync-formatting" (formatters pkgs) "treefmt --ci --walk filesystem";
      tests = check "state-sync-tests" (testTools pkgs) "just check";
    });
  };
}
