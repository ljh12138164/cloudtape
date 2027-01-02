package connectors

import (
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/scheduler"
)

func Registry(client *httpfetch.Client) map[string]scheduler.Connector {
	return map[string]scheduler.Connector{
		// Category 1: VPS & Dedicated
		"hetzner_auction":   &HetznerAuctionConnector{Client: client},
		"hetzner_dedicated": &HetznerDedicatedConnector{Client: client},
		"linode":            &LinodeConnector{Client: client},
		"vultr":             &VultrConnector{Client: client},
		"lightsail":         &LightsailConnector{Client: client},
		"scaleway":          &ScalewayConnector{Client: client},
		"ovh_vps":           &OVHVPSConnector{Client: client},
		"ovh_eco":           &OVHEcoConnector{Client: client},
		"bandwagonhost":     &BandwagonHostConnector{Client: client},
		"verda_vps":         &VerdaConnector{Client: client, Mode: "vps"},
		"azure_vms":         &AzureVMsConnector{Client: client},

		// Category 2: AI GPU & Inference API
		"openrouter":         &OpenRouterConnector{Client: client},
		"deepinfra":          &DeepInfraConnector{Client: client},
		"huggingface_router": &HuggingFaceRouterConnector{Client: client},
		"shadeform":          &ShadeformConnector{Client: client},
		"runpod":             &RunPodConnector{Client: client},
		"vast_ai":            &VastAIConnector{Client: client},
		"verda_gpu":          &VerdaConnector{Client: client, Mode: "gpu"},

		// Category 3: Global eSIM
		"esimaccess": &ESIMAccessConnector{Client: client},
		"airalo":     &AiraloConnector{Client: client},

		// Category 4: Domains & Cloud Infrastructure
		"porkbun":              &PorkbunConnector{Client: client},
		"cloudflare_registrar": &CloudflareRegistrarConnector{Client: client},
		"linode_infra":         &LinodeInfraConnector{Client: client},
		"cloudflare_infra":     &CloudflareInfraConnector{Client: client},
		"cloudflare_workers":   &CloudflareWorkersConnector{Client: client},
	}
}
